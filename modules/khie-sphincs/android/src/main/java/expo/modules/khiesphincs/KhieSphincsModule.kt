package expo.modules.khiesphincs

import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class KhieSphincsModule : Module() {
  // Keep CPU work off Expo's shared module queue without running multiple jobs at once.
  private val cryptoDispatcher = Dispatchers.Default.limitedParallelism(1)

  override fun definition() = ModuleDefinition {
    Name("KhieSphincs")

    AsyncFunction("derivePublicKey") Coroutine { mnemonic: String, path: String ->
      withContext(cryptoDispatcher) {
        SphincsCrypto.derivePublicKey(mnemonic, path)
      }
    }

    AsyncFunction("signDigest") Coroutine {
      mnemonic: String, path: String, expectedPublicKey: String, digest: String ->
      withContext(cryptoDispatcher) {
        SphincsCrypto.signDigest(mnemonic, path, expectedPublicKey, digest)
      }
    }
  }
}
