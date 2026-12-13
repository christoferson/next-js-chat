# Image input via Converse — limits (fetched 2026-12-13)

Sources:
- ImageBlock: https://docs.aws.amazon.com/bedrock/latest/APIReference/API_runtime_ImageBlock.html
- API restrictions: https://docs.aws.amazon.com/bedrock/latest/userguide/inference-api-restrictions.html
- Claude vision: https://platform.claude.com/docs/en/build-with-claude/vision
- Nova 2 multimodal: https://docs.aws.amazon.com/nova/latest/nova2-userguide/using-multimodal-models.html

## Bedrock (all models)
- `ImageBlock.format`: `png | jpeg | gif | webp`; source = bytes (or S3 location).
- Images/documents only allowed in `user` role messages.
- "Amazon Bedrock doesn't impose restrictions on image count and size. However,
  individual models may have specific image requirements."

## Claude (Bedrock)
- Base64/bytes sources only on Bedrock; **5 MB per image** (base64-encoded) on Bedrock;
  "a lower total request size" than the Claude API's 128 MB (exact Bedrock figure not stated).
- Max 8000×8000 px. Up to 600 images/request (100 on 200k-context models), but if a request
  has **more than 20 images** (incl. images resent from earlier turns) every image must be
  ≤ 3,000 px per side.
- Token cost: ⌈w/28⌉ × ⌈h/28⌉ visual tokens. Claude 4.7+ (all our Claude 5.x models):
  high-resolution tier, max long edge 2,576 px / 4,784 tokens; larger images are downscaled.
  e.g. 1000×1000 = 1,296 tokens; 1920×1080 = 2,691; 4K → 2576×1449 = 4,784.
- Animated GIF/WebP: first frame only.

## Amazon Nova 2 Lite
- PNG, JPEG, GIF, WebP (first frame of animations).
- Inline bytes: **25 MB total, max 5 images per request**; S3: 2 GB, 1000 images.
- Rescaled automatically; up to 8000×8000 px. **Flat 230 input tokens per image.**
- Supports bounding-box detection — returns boxes on a **[0, 1000] scale**.
- Limitations: limited multilingual image understanding, no people identification,
  limited spatial reasoning, small text → crop.

## GPT-6.x / Grok 4.7 / Kimi K3.1
- GPT-6.2 Sol card: Converse accepts `text` and `image` blocks in user messages (no
  `document` blocks). Grok 4.7 card: image input supported.
- Per-image size/count limits not documented on the cards fetched.
- **Live probe 2026-12-13** (Converse, us-east-1, PNG bytes): every model in lib/models.ts
  (Claude Haiku 5.5, Nova 2 Lite, GPT-6.3 Astra / 6.2 Sol / 6.1 Terra / 6 Luna, Grok 4.7,
  Kimi K3.1) accepted 1 image, 5 images, and one 3.6 MB image (1100×1100 noise PNG).
- Quirks seen: Nova 2 Lite misread tiny 64×64 solid-colour squares (others correct);
  GPT-6.x report implausibly low `usage.inputTokens` for images (2 tokens for the 3.6 MB
  image), so token metrics under-count image cost for GPT.

## Amazon Ergo 1.0
- Text-only (model card: input modality Text). Probe: an image block returns
  ValidationException "This model doesn't support the image content block". Marked
  `vision: false` in lib/models.ts — hidden on the image page, images rejected by /api/chat.

## Implications for the image page
- Lowest common denominator: **5 images per request** (Nova), and images are resent with
  history each turn, so the cap applies to the whole conversation.
- Downscale client-side to ≤ 2,576 px long edge (Claude's native max) and re-encode to
  JPEG/WebP to stay far below 5 MB/image and keep tokens/latency down.
