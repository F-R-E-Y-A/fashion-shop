/** CUA DUY NHAT cua core. Tang dung chung: khong biet nghiep vu, khong biet feature nao. */
export { pageTitle, STORE_NAME, STORE_TAGLINE } from './brand.js';
export {
  CART_MERGE_INTENT_TTL_MS,
  CART_MERGE_NOTICE_EVENT,
  type CartMergeIntent,
  type CartMergeSummary,
  clearCartMergeNotice,
  onCartMergeNotice,
  peekCartMergeNotice,
  rememberCartMergeIntent,
  saveCartMergeNotice,
  takeCartMergeIntent,
} from './cart-merge.js';
export { downloadBlob } from './download.js';
export { formatDateTime, formatPrice } from './format.js';
export {
  apiBlob,
  type ApiBlobResult,
  apiDel,
  ApiError,
  type ApiErrorBody,
  apiGet,
  type ApiGetOptions,
  apiOptionalAuthRequest,
  apiPatch,
  apiPost,
  apiRequest,
  type ApiRequestOptions,
  apiStream,
  hasAccessToken,
  openEventStream,
  type Page,
  postExternalForm,
  type QueryParams,
  setAccessTokenGetter,
  setAuthenticatedRequester,
} from './http.js';
export { responsiveImageProps, retryOriginalImage } from './image.js';
export { configureUncertainQueryDefaults, queryClient } from './queryClient.js';
export {
  classifyRequestError,
  isRateLimited,
  RATE_LIMITED_MESSAGE,
  rateLimitedMessage,
  requestErrorCode,
  type RequestErrorKind,
  requestErrorText,
  type RequestTarget,
  shouldRetryRequest,
} from './request-errors.js';
export { isAdminQueryForActor, samePaginatedQuery, sessionQueryKeys } from './session-cache.js';
export {
  announceCartAdded,
  CART_ADDED_EVENT,
  type CartAddedDetail,
  OPEN_SEARCH_EVENT,
  requestOpenSearch,
} from './ui-events.js';
