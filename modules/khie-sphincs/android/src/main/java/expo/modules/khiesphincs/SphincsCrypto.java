package expo.modules.khiesphincs;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.Normalizer;
import java.util.Arrays;

import org.bouncycastle.crypto.AsymmetricCipherKeyPair;
import org.bouncycastle.crypto.digests.SHA256Digest;
import org.bouncycastle.crypto.digests.SHA512Digest;
import org.bouncycastle.crypto.generators.HKDFBytesGenerator;
import org.bouncycastle.crypto.generators.PKCS5S2ParametersGenerator;
import org.bouncycastle.crypto.params.HKDFParameters;
import org.bouncycastle.crypto.params.KeyParameter;
import org.bouncycastle.crypto.params.ParametersWithRandom;
import org.bouncycastle.crypto.params.SLHDSAParameters;
import org.bouncycastle.crypto.params.SLHDSAPublicKeyParameters;
import org.bouncycastle.crypto.params.SLHDSAPrivateKeyParameters;
import org.bouncycastle.crypto.signers.SLHDSASigner;
import org.bouncycastle.crypto.signers.slhdsa.SLHDSAEngine;
import org.bouncycastle.util.encoders.Hex;

final class SphincsCrypto {
    private static final SLHDSAParameters PARAMETERS = SLHDSAParameters.sha2_128s;
    private static final int PART_SIZE = 16;
    private static final SecureRandom RANDOM = new SecureRandom();

    private SphincsCrypto() {}

    static String derivePublicKey(String mnemonic, String path) {
        AsymmetricCipherKeyPair keys = derive(mnemonic, path);
        try {
            return "0x" + Hex.toHexString(publicKey(keys));
        } finally {
            ((SLHDSAPrivateKeyParameters) keys.getPrivate()).destroy();
        }
    }

    static String signDigest(String mnemonic, String path, String expectedPublicKey, String digest) {
        byte[] expected = decode32(expectedPublicKey);
        byte[] message = decode32(digest);
        AsymmetricCipherKeyPair keys = derive(mnemonic, path);
        SLHDSAPrivateKeyParameters key = (SLHDSAPrivateKeyParameters) keys.getPrivate();
        try {
            if (!MessageDigest.isEqual(expected, publicKey(keys))) {
                return null;
            }
            SLHDSASigner signer = new SLHDSASigner();
            signer.init(true, new ParametersWithRandom(key, RANDOM));
            return "0x" + Hex.toHexString(signer.generateSignature(message));
        } finally {
            key.destroy();
        }
    }

    private static byte[] publicKey(AsymmetricCipherKeyPair keys) {
        return ((SLHDSAPublicKeyParameters) keys.getPublic()).getEncoded();
    }

    private static AsymmetricCipherKeyPair derive(String mnemonic, String path) {
        // Match legacy BIP-39 (empty passphrase), then the existing Khie HKDF domain.
        byte[] password = Normalizer.normalize(mnemonic, Normalizer.Form.NFKD)
            .getBytes(StandardCharsets.UTF_8);
        byte[] master = null;
        byte[] seed = new byte[3 * PART_SIZE];
        byte[] secretSeed = null;
        byte[] secretPrf = null;
        try {
            PKCS5S2ParametersGenerator pbkdf = new PKCS5S2ParametersGenerator(new SHA512Digest());
            pbkdf.init(password, "mnemonic".getBytes(StandardCharsets.UTF_8), 2048);
            master = ((KeyParameter) pbkdf.generateDerivedParameters(512)).getKey();
            HKDFBytesGenerator hkdf = new HKDFBytesGenerator(new SHA256Digest());
            hkdf.init(new HKDFParameters(master, null, path.getBytes(StandardCharsets.UTF_8)));
            hkdf.generateBytes(seed, 0, seed.length);
            secretSeed = Arrays.copyOfRange(seed, 0, PART_SIZE);
            secretPrf = Arrays.copyOfRange(seed, PART_SIZE, 2 * PART_SIZE);
            return SLHDSAEngine.implGenerateKeyPair(
                PARAMETERS, secretSeed, secretPrf,
                Arrays.copyOfRange(seed, 2 * PART_SIZE, 3 * PART_SIZE)
            );
        } finally {
            // Clear owned buffers; Java strings and library-internal copies are GC-managed.
            Arrays.fill(password, (byte) 0);
            if (master != null) Arrays.fill(master, (byte) 0);
            Arrays.fill(seed, (byte) 0);
            if (secretSeed != null) Arrays.fill(secretSeed, (byte) 0);
            if (secretPrf != null) Arrays.fill(secretPrf, (byte) 0);
        }
    }

    private static byte[] decode32(String hex) {
        if (hex.length() != 66 || !hex.startsWith("0x")) {
            throw new IllegalArgumentException("Expected a 32-byte hex value");
        }
        return Hex.decodeStrict(hex.substring(2));
    }
}
