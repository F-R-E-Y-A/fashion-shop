/** Cua duy nhat cua phan he uploads. Hop dong cong bo ghi o README.md cung thu muc. */
export {
  UploadConfigResponse,
  type UploadPurpose,
  UploadTicketResponse,
} from './dto/upload.dto.js';
export { MEDIA_KEY_PATTERN } from './media-key.js';
export { UploadsModule } from './uploads.module.js';
export {
  HOMEPAGE_MEDIA_ROOT,
  PRODUCT_MEDIA_ROOT,
  type ResolvedMedia,
  UploadsService,
} from './uploads.service.js';
