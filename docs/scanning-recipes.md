# Scanning a recipe

Open **Add a recipe → Import from photo**. Photograph one recipe in good light. Choose up to three pages, move them into reading order, rotate sideways pages, then tap **Extract text**. The English reader works best with print. Compare the extraction with the card, especially fractions, teaspoons versus tablespoons, temperatures and ranges. The scan fills **Recipe text** directly. Edit it there, then tap **Review recipe**. If the field already contains a recipe, confirm before replacing it.

On iPhone, you can skip **Extract text**. Tap the Recipe text field and open its editing menu. If **AutoFill → Scan Text** appears, aim at the card and tap **Insert**. In Camera or Photos, tap Detect Text, select the recipe, copy it and paste into **Recipe text**. Open **iPhone Live Text → Clean up pasted text** to remove list bullets and tidy wrapped instructions. **Undo cleanup** restores the paste before you edit. [Apple’s Live Text guide](https://support.apple.com/guide/iphone/iph37fdd714b/ios)

Photo scans apply the same cleanup automatically. Open **Original extraction** to compare punctuation and line breaks with the reader’s output. Cleanup preserves fractions, degrees and ranges, and leaves ambiguous breaks for review.

The reader accepts still JPEG, PNG, WebP and browser-decodable HEIC files up to 12 MiB and 60 megapixels each. An iPhone may provide a converted JPEG. If the picker supplies an unsupported HEIC or the handwriting is hard to read, take a screenshot or open the photo in Photos, tap Live Text, select and copy the text, then paste it in the recipe form. You can also type corrections by hand.

Scans stay in browser memory. To send a recipe to the cookbook owner without signing in, review it, open the preview and choose **Copy YAML** or **Download YAML**. Send that copy using an app you choose. The owner can paste it into the importer and review it. **Add Recipe on GitHub** prepares a public issue for deliberate submission. Only approved submitters can start the recipe PR workflow.

## Runtime and model

Extraction loads the site's own Tesseract.js 7.0.0 worker, one matching Tesseract.js-core 7.0.0 LSTM runtime and the English fast model. A cold scan requests about 5.7 MiB before HTTP transfer compression. The build includes three core variants for browser compatibility, about 13.2 MiB total with the worker, model and licenses. Model assets load only after Extract text. Pages run sequentially with a 2,400-pixel maximum raster edge. The worker terminates on completion, cancellation, timeout or page departure.

The vendored model matches the unpacked upstream 4.1.0 English data, SHA-256 `7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2`. The build verifies the compressed file separately. The distribution includes the Apache-2.0 licenses and the worker bundle's third-party notices. [English model](https://github.com/tesseract-ocr/tessdata_fast/blob/4.1.0/eng.traineddata) · [Tesseract.js](https://github.com/naptha/tesseract.js) · [Tesseract.js-core](https://github.com/naptha/tesseract.js-core)
