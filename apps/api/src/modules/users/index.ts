/** CUA DUY NHAT cua phan he users. Hop dong cong bo ghi o README.md cung thu muc. */
export { CheckoutAddressService, type InlineAddressInput } from './checkout-address.service.js';
// Luat truong lien he dung chung cho dia chi khach nhap tai trang thanh toan (ADR-236).
export {
  DETAIL_ADDRESS_MAX,
  DETAIL_ADDRESS_MIN,
  IsDetailAddress,
  IsMobilePhone,
  IsPersonName,
  IsPostalCode,
  MOBILE_PHONE_PATTERN,
  PERSON_NAME_MAX,
} from './dto/contact-fields.js';
export { UsersModule } from './users.module.js';
