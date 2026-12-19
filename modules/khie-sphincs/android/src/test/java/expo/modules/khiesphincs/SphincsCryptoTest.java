package expo.modules.khiesphincs;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.bouncycastle.crypto.params.SLHDSAParameters;
import org.bouncycastle.crypto.params.SLHDSAPublicKeyParameters;
import org.bouncycastle.crypto.signers.SLHDSASigner;
import org.bouncycastle.util.encoders.Hex;
import org.junit.Test;

public class SphincsCryptoTest {
    private static final String PATH = "khie/ckb/slh-dsa-sha2-128s/v1";
    private static final String MNEMONIC = "abandon abandon abandon abandon abandon abandon "
        + "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon "
        + "abandon abandon abandon abandon abandon abandon abandon art";
    // From the wallet's existing Noble compatibility test.
    private static final String PUBLIC_KEY =
        "0x76cd8809f8f1b818fda8adb99e82bd84122e784947af5ed2900022629dd0be4f";
    private static final String DIGEST = "0x0123456789abcdef0123456789abcdef"
        + "0123456789abcdef0123456789abcdef";

    @Test
    public void derivesTheLegacyPublicKey() {
        assertEquals(PUBLIC_KEY, SphincsCrypto.derivePublicKey(MNEMONIC, PATH));
    }

    @Test
    public void signsTheUnchangedDigestAndRejectsAWrongWallet() {
        String signature = SphincsCrypto.signDigest(MNEMONIC, PATH, PUBLIC_KEY, DIGEST);
        assertEquals(7856, (signature.length() - 2) / 2);
        SLHDSASigner verifier = new SLHDSASigner();
        verifier.init(false, new SLHDSAPublicKeyParameters(
            SLHDSAParameters.sha2_128s, Hex.decodeStrict(PUBLIC_KEY.substring(2))
        ));
        assertTrue(verifier.verifySignature(
            Hex.decodeStrict(DIGEST.substring(2)), Hex.decodeStrict(signature.substring(2))
        ));
        assertNull(SphincsCrypto.signDigest(MNEMONIC, PATH,
            "0x0000000000000000000000000000000000000000000000000000000000000000", DIGEST));
    }
}
