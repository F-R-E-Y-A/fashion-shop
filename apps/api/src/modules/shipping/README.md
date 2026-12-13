# Shipping — hợp đồng public

Import `ShippingModule`/`ShippingService` qua `index.ts`.

- `resolveCarrierQuote({ areaId, weightGrams, insuranceValue? })`: chạy **ngoài** transaction để gọi GHN `POST /v2/shipping-order/fee` (và `/leadtime` best-effort) với timeout ngắn (`GHN_QUOTE_TIMEOUT_MS`), cache theo `(host, areaId, weightGrams, insuranceValue)` kèm gom single-flight (`GHN_QUOTE_CACHE_TTL_MS`); mọi lỗi/chưa cấu hình/chưa ánh xạ đều ghi log cảnh báo và trả `source: 'RATE_TABLE'`.
- `quote(areaId, subtotalAfterDiscount, tx?, { carrierQuote? })`: trả `{ rateId, fee, carrierFee, source, expectedDeliveryAt, freeShippingThreshold }`; đọc ngưỡng miễn phí ship động từ `ShopSettingsService.getFreeShipThreshold(tx)` (mặc định 500.000đ, `0` là miễn phí mọi đơn) và vẫn giữ `carrierFee` gốc để lưu vào đơn phục vụ đối chiếu.
- `estimatePackageWeightGrams(items)` & `clearQuoteCache()`: ước lượng cân nặng mặc định 200g/sản phẩm (tối thiểu 200g) và xóa cache báo giá cho kiểm thử.
- `getCarrierConfig()`: trả cấu hình kết nối GHN Sandbox (`ghnConfigured`, `mode: 'GHN_SANDBOX' | 'MOCK_ONLY'`).
- `createShipment(orderId, dto, actorUserId?)`: tạo vận đơn theo `mode` (`AUTO` ưu tiên GHN Sandbox và tự dự phòng mô phỏng khi lỗi, `GHN` bắt buộc cổng GHN, `MOCK` mô phỏng `GHN-SBX-...`), chuyển đơn `CONFIRMED` → `PROCESSING` hoặc gửi `notifyShipmentCreated` nếu đã `PROCESSING`.
- `syncShipmentFromCarrier(orderId, actorUserId?)`: truy vấn trạng thái thực tế từ GHN Sandbox (`POST/GET /v2/shipping-order/detail`) và đồng bộ `Shipment`/`Order`.
- `updateShipmentStatus(orderId, status, actorUserId?, note?, meta?)`: cập nhật trạng thái vận đơn, giữ khóa `OrdersService.lock`, đồng bộ `Order`/`Payment`/`Inventory`/`Notifications`.
- `handleGhnWebhook(rawPayload)` & `handleWebhook(payload)`: xử lý callback từ GHN (`POST /api/shipping/webhook/ghn`) hoặc webhook nội bộ (`POST /api/shipping/webhook`), bảo vệ idempotency và chặn lùi trạng thái.

[Chính sách và luồng nghiệp vụ](../../../../../docs/features/shipping/README.md) · [ADR-032](../../../../../docs/LOG.md#adr-032) · [ADR-070](../../../../../docs/features/shipping/LOG.md#adr-070) · [ADR-203](../../../../../docs/features/shipping/LOG.md#adr-203).
