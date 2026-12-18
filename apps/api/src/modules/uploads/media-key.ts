/**
 * Hinh dang khoa anh (public_id) may chu cap: `<thu muc goc>/<userId>/<24 hex>`. Moi doan khong
 * rong, chi gom chu, so, `_`, `-`; khong co `.` nen khong co `.`/`..` leo thu muc tren URL kho
 * (BUG-020). UploadsService.resolveMedia va DTO anh quan tri dung chung mau nay.
 */
export const MEDIA_KEY_PATTERN = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;
