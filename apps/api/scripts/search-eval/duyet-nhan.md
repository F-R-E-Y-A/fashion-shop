# Duyệt nhãn bộ đánh giá tìm kiếm v2

Nhãn đã duyệt: Claude (AI) duyệt ngày 18/12/2026 theo lời Bảo giao; Bảo không tự duyệt từng nhãn. So với nhãn nháp: 40 câu giữ nguyên, 40 câu sửa, 538 cặp câu–sản phẩm đổi mức. Quy ước: mức 2 = đúng thứ khách gõ và đủ mọi điều kiện trong câu; mức 1 = khách chấp nhận được; giá và đối tượng là điều kiện cứng.

Sinh từ `bo-cau-v2.json` bằng `npm run search:labels -w apps/api`; sửa nhãn trong tệp JSON rồi sinh lại, không sửa tay tệp này.
Mức 2 = đúng ý, mức 1 = chấp nhận được; sản phẩm không liệt kê = không liên quan. Câu không có nhãn là câu shop không bán (kỳ vọng 0 kết quả).
Mỗi mức chỉ hiện tối đa 12 sản phẩm đầu; danh sách đầy đủ nằm trong JSON.

## Bộ dev (50 câu)

### D01. áo thun nam

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (25): Áo chạy nam chữ Run Fast; Áo cotton nam be in chữ Ohana; Áo cotton nam phom rộng chữ mùa hè; Áo tập nam chữ Training in thân; Áo tập nam polyester với tay raglan; Áo thun chạy nam in chữ phom ôm; Áo thun cotton nam dáng vừa túi ốp; Áo thun cotton nam họa tiết City Lines; Áo thun cotton nam in Summer Together; Áo thun gân cotton nam màu ngọc lam; Áo thun nam 24H tông trung tính; Áo thun nam be in hình hoạt họa; ... và 13 sản phẩm khác
- Mức 1 (36): Áo ba lỗ nam với đường can ngực; Áo ba lỗ thể thao nam mảng màu phối; Polo mắt chim nam họa tiết thuyền; Polo mắt chim nam xanh lục phối màu; Polo nam bo dệt nổi vải Coolmax; Polo nam bo dệt với đường kẻ in; Polo nam chi tiết dây dệt; Polo nam dáng ôm nẹp dây dệt; Polo nam dệt interlock hai mặt; Polo nam họa tiết lưng phối bo; Polo nam họa tiết phom slim; Polo nam in chữ Everyday Wear; ... và 24 sản phẩm khác

### D02. ao so mi nu

Nhóm: khong-dau. Trạng thái: ai-duyet.

- Mức 2 (29): Áo sơ mi trắng cổ cao xếp vai; Sơ mi cotton nữ dài tay phom ôm; Sơ mi cotton nữ dáng regular; Sơ mi cotton thô nữ tay dài; Sơ mi crop nữ với túi ốp; Sơ mi denim giấy nữ phom rộng; Sơ mi dệt kim nữ tay cài cúc; Sơ mi nữ cổ Đức phối tay voan; Sơ mi nữ cổ Đức vai chờm; Sơ mi nữ cổ tim vai nhún; Sơ mi nữ cổ ve hai chi tiết cổ và túi; Sơ mi nữ dài tay nẹp ẩn; ... và 17 sản phẩm khác
- Mức 1 (1): Áo crop gingham nữ tay bồng

### D03. polo dưới 300k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (54): Polo crop nữ dáng vừa dệt mắt chim; Polo crop nữ tím than vải Ponte Roma; Polo crop nữ vải pique có hình in; Polo đỏ nữ tổ ong có mảng phối; Polo mắt chim nam họa tiết thuyền; Polo mắt chim nam xanh lục phối màu; Polo mắt chim nữ đen nẹp bo kẻ; Polo nam bo dệt nổi vải Coolmax; Polo nam bo dệt với đường kẻ in; Polo nam dáng ôm nẹp dây dệt; Polo nam dệt interlock hai mặt; Polo nam họa tiết lưng phối bo; ... và 42 sản phẩm khác

### D04. áo đi biển cho nữ

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (30): Áo cotton compact nữ phom rộng in Club; Áo cotton crop nữ có hình in trước ngực; Áo cotton nữ cổ tròn in chữ Mine; Áo cotton nữ dáng rộng in chủ đề mùa hè; Áo cotton nữ dáng suông in hình gấu; Áo cotton nữ oversize in Ignite; Áo cotton trắng nữ hình in Magic; Áo crop gingham nữ tay bồng; Áo crop nữ cổ mở rộng; Áo crop nữ dệt gân vải pha cotton; Áo thun cotton nữ dệt gân dáng ôm; Áo thun cotton nữ hình hoạt họa cỡ lớn; ... và 18 sản phẩm khác
- Mức 1 (37): Áo sơ mi trắng cổ cao xếp vai; Áo tập nữ phối mảng lưới; Áo thể thao nữ dệt melange cam hồng; Áo thun nữ kiểu cổ leo vải pha cotton; Áo thun nữ tập luyện kiểu cơ bản; Áo thun tập nữ cam đất chữ Out of Bounds; Áo thun tập nữ họa tiết hồng chuyển sắc; Áo thun tập nữ trắng hoặc tím; Khoác chống nắng nữ nền nylon; Khoác chống nắng nữ thân dài; Polo cotton nữ sọc hồng phom vừa; Polo crop nữ dáng vừa dệt mắt chim; ... và 25 sản phẩm khác

### D05. quần jeans nam

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (13): Jeans baggy nam chàm mài xước; Jeans denim nam kiểu cơ bản phom slim; Jeans denim nam ống thẳng tông chàm; Jeans denim nam slim hai tông xanh; Jeans nam dáng ôm phối chỉ và mác da; Jeans nam dáng slim hai sắc chàm; Jeans nam dáng vừa vải pha Coolmax; Jeans nam đen dáng regular; Jeans nam đen phom regular vải pha Coolmax; Jeans nam phom vừa với vệt mài xước; Jeans nam slim có đường can túi; Jeans nam slim rách gối có viscose; ... và 1 sản phẩm khác
- Mức 1 (8): Quần nam dáng slim bề mặt kiểu denim; Quần nam regular bề mặt kiểu denim; Short denim nam cạp phối cúc; Short denim nam dáng suông túi ốp; Short jeans cotton nam cạp chun dáng suông; Short jeans nam tông đen cạp chun; Short jeans nam xanh nhạt gấu xắn; Short nam kiểu denim gấu gập

### D06. quan jean nu

Nhóm: khong-dau, chinh-ta. Trạng thái: ai-duyet.

- Mức 2 (18): Jeans cotton nữ dáng barrel tông chàm; Jeans cotton nữ dáng suông nền trơn; Jeans cotton nữ ống suông cúc sau; Jeans cotton nữ ống suông với cạp chun; Jeans denim nữ ống vẩy tông xanh; Jeans giấy nữ eo chun dây buộc; Jeans hồng nữ cạp cao ống rộng; Jeans nữ cạp cao ống suông túi chéo; Jeans nữ chàm ống rộng chiết ly ở cạp; Jeans nữ dáng suông cạp chéo; Jeans nữ dáng suông với túi vuông; Jeans nữ ống côn có túi xẻ; ... và 6 sản phẩm khác
- Mức 1 (3): Short jeans nữ chiết ly có cúc ở gấu; Short jeans nữ ống đứng trên gối; Short jeans nữ ống suông cạp chéo

### D07. áo khoác nữ

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (10): Khoác chống nắng nữ nền nylon; Khoác chống nắng nữ thân dài; Khoác denim nữ dáng crop xanh; Khoác jeans xanh lửng cho nữ; Khoác nỉ nữ trắng cổ đứng; Khoác nữ đường sọc thể thao; Khoác nylon nữ phong cách thể thao; Măng tô đen ngắn phối đai; Măng tô lửng đai thắt cho nữ; Măng tô nữ suông với đai thắt

### D08. áo khoác nam

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (2): Bomber nam với đường cắt ngang ngực; Khoác nỉ nam khóa kéo tay phối

### D09. áo khoác chống nắng

Nhóm: y-dinh. Trạng thái: ai-duyet.

- Mức 2 (2): Khoác chống nắng nữ nền nylon; Khoác chống nắng nữ thân dài
- Mức 1 (1): Khoác nylon nữ phong cách thể thao

### D10. măng tô

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (3): Măng tô đen ngắn phối đai; Măng tô lửng đai thắt cho nữ; Măng tô nữ suông với đai thắt

### D11. short nam

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (23): Short chạy nam dáng 6,5 inch; Short denim nam cạp phối cúc; Short denim nam dáng suông túi ốp; Short jeans cotton nam cạp chun dáng suông; Short jeans nam tông đen cạp chun; Short jeans nam xanh nhạt gấu xắn; Short kaki cotton nam có túi hộp; Short kaki cotton nam dáng ống đứng; Short kaki nam xám hoặc ngọc lam; Short nam be vải đũi cạp chun; Short nam đường chỉ nổi tương phản; Short nam kiểu denim gấu gập; ... và 11 sản phẩm khác

### D12. quần short nữ

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (10): Short dạ nữ có đai kim loại; Short đen nữ kiểu giả váy; Short jeans nữ chiết ly có cúc ở gấu; Short jeans nữ ống đứng trên gối; Short jeans nữ ống suông cạp chéo; Short nữ dáng lửng ba sắc; Short nữ kiểu denim có cúc chỉnh cạp; Short nữ phom rộng bảng màu trung tính; Short nữ Yoguu có túi hộp; Short tập nữ kiểu cơ bản đen hoặc ghi

### D13. quần đùi thể thao nam

Nhóm: y-dinh. Trạng thái: ai-duyet.

- Mức 2 (6): Short chạy nam dáng 6,5 inch; Short tập nam 6,5 inch có vải phối; Short tập nam màu ghi in mặt sau; Short thể thao nam cạp di động; Short thể thao nam in dọc sườn; Short thể thao nam tông đen ghi tím than
- Mức 1 (4): Short kaki nam xám hoặc ngọc lam; Short nam xanh da trời cạp chun; Short nỉ nam dáng rộng Yoguu; Short polyester nam nền navy hoặc đen

### D14. đồ tập gym nữ

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (12): Áo tập nữ phối mảng lưới; Áo thể thao nữ dệt melange cam hồng; Áo thun nữ tập luyện kiểu cơ bản; Áo thun tập nữ cam đất chữ Out of Bounds; Áo thun tập nữ họa tiết hồng chuyển sắc; Áo thun tập nữ trắng hoặc tím; Legging nữ đen có hai túi khóa; Legging tập nữ có túi sườn; Polo tập nữ cổ nẹp khóa; Polo tập nữ nền trắng; Quần thể thao nữ có túi ở cạp; Short tập nữ kiểu cơ bản đen hoặc ghi
- Mức 1 (6): Áo crop nữ dệt gân vải pha cotton; Khoác nỉ nữ trắng cổ đứng; Khoác nữ đường sọc thể thao; Khoác nylon nữ phong cách thể thao; Polo thể thao nữ có hình in ở vai; Polo thể thao nữ họa tiết in toàn thân

### D15. đồ chạy bộ nam

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (3): Áo chạy nam chữ Run Fast; Áo thun chạy nam in chữ phom ôm; Short chạy nam dáng 6,5 inch
- Mức 1 (21): Áo ba lỗ nam với đường can ngực; Áo ba lỗ thể thao nam mảng màu phối; Áo tập nam chữ Training in thân; Áo tập nam polyester với tay raglan; Áo thun nam họa tiết thể thao dáng ôm; Áo thun nam slim phối sườn melange; Áo thun tập họa tiết in gấu ép; Áo thun tập nam kiểu cơ bản; Áo thun tập nam raglan in bên sườn; Áo thun tập nam slim nền vải pha; Áo thun thể thao nam chữ Athletic; Áo thun thể thao nam đường tay raglan; ... và 9 sản phẩm khác

### D16. áo polo nam trắng

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (2): Polo nam trắng dệt tổ ong bo phối; Polo trắng nam tay raglan xẻ tà
- Mức 1 (16): Polo mắt chim nam họa tiết thuyền; Polo nam bo dệt nổi vải Coolmax; Polo nam bo dệt với đường kẻ in; Polo nam chi tiết dây dệt; Polo nam dáng ôm nẹp dây dệt; Polo nam dệt interlock hai mặt; Polo nam in chữ Everyday Wear; Polo nam nền đen trắng in họa tiết; Polo nam nẹp chéo phối màu; Polo nam pique dáng cơ bản; Polo nam thể thao điểm bo phối; Polo nam thể thao phối cầu vai sau; ... và 4 sản phẩm khác

### D17. áo sơ mi trắng

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (2): Áo sơ mi trắng cổ cao xếp vai; Sơ mi nam trắng tay dài phối nẹp
- Mức 1 (28): Sơ mi caro nam tay ngắn nền xanh; Sơ mi cotton nữ dài tay phom ôm; Sơ mi cotton nữ dáng regular; Sơ mi cotton thô nữ tay dài; Sơ mi dệt kim nữ tay cài cúc; Sơ mi nam cotton phom rộng túi kiểu; Sơ mi nam kẻ xanh tay dài; Sơ mi nam polyester tay ngắn; Sơ mi nam sợi tre họa tiết nền trắng; Sơ mi nam tay cộc phối túi; Sơ mi nam tay ngắn gấu ngang; Sơ mi nam trơn tay dài nền polyester; ... và 16 sản phẩm khác

### D18. so mi nam tay dai

Nhóm: khong-dau. Trạng thái: ai-duyet.

- Mức 2 (11): Sơ mi nam cotton phom rộng túi kiểu; Sơ mi nam dệt kim tay dài tím than; Sơ mi nam kẻ đen tay dài vải tre; Sơ mi nam kẻ xanh tay dài; Sơ mi nam sọc xanh cổ phối; Sơ mi nam tay dài có túi ốp; Sơ mi nam tay dài phom vừa in họa tiết; Sơ mi nam trắng tay dài phối nẹp; Sơ mi nam trơn tay dài nền polyester; Sơ mi nam xanh dài tay; Sơ mi Oxford nam cổ trụ

### D19. sơ mi nam tay ngắn

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (13): Sơ mi caro nam tay ngắn nền xanh; Sơ mi họa tiết tím than ngắn tay; Sơ mi nam caro ngắn tay tông ghi xanh; Sơ mi nam họa tiết tay cộc có túi; Sơ mi nam kẻ tím than có túi ngực; Sơ mi nam melange tay ngắn túi ngực; Sơ mi nam polyester tay ngắn; Sơ mi nam sợi tre họa tiết nền trắng; Sơ mi nam sợi tre tay ngắn tím than; Sơ mi nam tay cộc phối túi; Sơ mi nam tay ngắn gấu ngang; Sơ mi nam vạt ngang caro phom vừa; ... và 1 sản phẩm khác

### D20. sơ mi công sở nữ

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (24): Áo sơ mi trắng cổ cao xếp vai; Sơ mi cotton nữ dài tay phom ôm; Sơ mi cotton nữ dáng regular; Sơ mi dệt kim nữ tay cài cúc; Sơ mi nữ cổ Đức phối tay voan; Sơ mi nữ cổ Đức vai chờm; Sơ mi nữ cổ tim vai nhún; Sơ mi nữ cổ ve hai chi tiết cổ và túi; Sơ mi nữ dài tay nẹp ẩn; Sơ mi nữ dài tay với đường thêu nẹp; Sơ mi nữ dài tay với nơ hoa; Sơ mi nữ dệt kim cổ choker; ... và 12 sản phẩm khác
- Mức 1 (4): Sơ mi cotton thô nữ tay dài; Sơ mi crop nữ với túi ốp; Sơ mi nữ đen ngắn tay thiết kế lệch; Sơ mi nữ sọc màu vải pha cotton

### D21. đồ đi làm nam

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (20): Quần âu baggy nam ly xếp trước; Quần âu nam classic cạp di động; Quần âu nam đen hoặc tím than cạp linh hoạt; Quần âu nam gấu ngang mắt cá cạp linh hoạt; Quần âu nam màu be dài ngang mắt cá; Quần âu nam phom slim bảng màu trung tính; Quần âu nam xám dáng ống đứng; Quần âu polyester nam tông xám ngang mắt cá; Quần tây nam có khóa kéo dài ngang mắt cá; Quần tây nam phom ôm có cạp phối; Quần tây nam slim polyester cạp di động; Sơ mi nam dệt kim tay dài tím than; ... và 8 sản phẩm khác
- Mức 1 (27): Jeans nam đen phom regular vải pha Coolmax; Kaki cotton nam dáng cơ bản; Kaki cotton nam phom relax; Kaki nam cạp linh hoạt vải cotton; Kaki nam phom vừa nền polyester; Kaki nam phom vừa với đai sườn cài cúc; Kaki nam regular tông xám đen navy; Kaki nam slim vải pha cotton; Kaki nam vải pha với túi sườn phối; Polo mắt chim nam họa tiết thuyền; Polo nam nền đen trắng in họa tiết; Polo nam với họa tiết monogram; ... và 15 sản phẩm khác

### D22. quần tây nữ

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (14): Quần âu baggy nữ đai chun; Quần âu baggy nữ ly xếp hai cúc; Quần âu nữ ống côn vải pha elastane; Quần âu nữ regular kiểu suông cơ bản; Quần âu nữ suông có đường ly xếp; Quần âu nữ suông có ly và túi cơi chéo; Quần âu nữ suông nền kẻ nâu; Quần âu nữ vải dệt thoi dáng ống đứng; Quần tây baggy nữ phối thắt lưng; Quần tây nữ be ống loe; Quần tây nữ cạp đôi có đỉa trang trí; Quần tây nữ đen ống suông vải pha; ... và 2 sản phẩm khác
- Mức 1 (3): Quần dài nữ dáng suông đai liền eo; Quần dài nữ loe có chữ dập; Quần dài nữ ống suông ly kép dây rút

### D23. quần âu nam

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (11): Quần âu baggy nam ly xếp trước; Quần âu nam classic cạp di động; Quần âu nam đen hoặc tím than cạp linh hoạt; Quần âu nam gấu ngang mắt cá cạp linh hoạt; Quần âu nam màu be dài ngang mắt cá; Quần âu nam phom slim bảng màu trung tính; Quần âu nam xám dáng ống đứng; Quần âu polyester nam tông xám ngang mắt cá; Quần tây nam có khóa kéo dài ngang mắt cá; Quần tây nam phom ôm có cạp phối; Quần tây nam slim polyester cạp di động

### D24. quan kaki nam

Nhóm: khong-dau. Trạng thái: ai-duyet.

- Mức 2 (8): Kaki cotton nam dáng cơ bản; Kaki cotton nam phom relax; Kaki nam cạp linh hoạt vải cotton; Kaki nam phom vừa nền polyester; Kaki nam phom vừa với đai sườn cài cúc; Kaki nam regular tông xám đen navy; Kaki nam slim vải pha cotton; Kaki nam vải pha với túi sườn phối
- Mức 1 (4): Jogger kaki nam với túi ốp; Short kaki cotton nam có túi hộp; Short kaki cotton nam dáng ống đứng; Short kaki nam xám hoặc ngọc lam

### D25. quần jogger

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (1): Jogger kaki nam với túi ốp
- Mức 1 (4): Quần gió nam thể thao Never Too Late; Quần tập nam gấu chun có đường lé; Quần thể thao nam ống bo gấu; Quần thể thao nữ có túi ở cạp

### D26. legging

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (2): Legging nữ đen có hai túi khóa; Legging tập nữ có túi sườn

### D27. áo crop

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (11): Áo cotton crop nữ có hình in trước ngực; Áo crop gingham nữ tay bồng; Áo crop nữ cổ mở rộng; Áo crop nữ dệt gân vải pha cotton; Áo thun crop nữ cotton Yoguu; Áo thun crop nữ phom ôm; Polo crop nữ dáng vừa dệt mắt chim; Polo crop nữ tím than vải Ponte Roma; Polo crop nữ vải pique có hình in; Polo nữ crop dệt mắt chim bo phối; Sơ mi crop nữ với túi ốp
- Mức 1 (3): Baby tee cotton nữ hình in hoạt họa; Khoác denim nữ dáng crop xanh; Khoác jeans xanh lửng cho nữ

### D28. bay tee

Nhóm: chinh-ta. Trạng thái: ai-duyet.

- Mức 2 (1): Baby tee cotton nữ hình in hoạt họa
- Mức 1 (5): Áo cotton crop nữ có hình in trước ngực; Áo crop nữ cổ mở rộng; Áo crop nữ dệt gân vải pha cotton; Áo thun crop nữ cotton Yoguu; Áo thun crop nữ phom ôm

### D29. áo thun trắng nữ

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (4): Áo cotton nữ oversize in Ignite; Áo cotton trắng nữ hình in Magic; Áo thun cotton nữ trắng in hoa iris; Áo thun tập nữ trắng hoặc tím
- Mức 1 (34): Áo cotton compact nữ phom rộng in Club; Áo cotton crop nữ có hình in trước ngực; Áo cotton nữ cổ tròn in chữ Mine; Áo cotton nữ dáng suông in hình gấu; Áo crop nữ cổ mở rộng; Áo crop nữ dệt gân vải pha cotton; Áo thun cotton nữ dệt gân dáng ôm; Áo thun cotton nữ nhiều sắc; Áo thun cotton nữ thiết kế tay liền; Áo thun crop nữ cotton Yoguu; Áo thun crop nữ phom ôm; Áo thun gân nữ có họa tiết; ... và 22 sản phẩm khác

### D30. áo tím than

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (8): Polo crop nữ tím than vải Ponte Roma; Polo navy nam có cổ phối và hình in; Polo thể thao nam tím than nẹp phối; Sơ mi họa tiết tím than ngắn tay; Sơ mi nam dệt kim tay dài tím than; Sơ mi nam họa tiết tay cộc có túi; Sơ mi nam kẻ tím than có túi ngực; Sơ mi nam sợi tre tay ngắn tím than
- Mức 1 (43): Áo chạy nam chữ Run Fast; Áo crop gingham nữ tay bồng; Áo tập nam polyester với tay raglan; Áo thun chạy nam in chữ phom ôm; Áo thun cotton nam dáng vừa túi ốp; Áo thun cotton nam in Summer Together; Áo thun gân nữ có họa tiết; Áo thun nam cotton in Urban Grid; Áo thun nữ dáng suông cổ rộng; Áo thun nữ viền cổ gân bản 3 cm; Áo thun tập họa tiết in gấu ép; Áo thun tập nam raglan in bên sườn; ... và 31 sản phẩm khác

### D31. quần màu be

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (3): Quần âu nam màu be dài ngang mắt cá; Quần tây nữ be ống loe; Short nam be vải đũi cạp chun
- Mức 1 (23): Kaki cotton nam dáng cơ bản; Kaki nam cạp linh hoạt vải cotton; Kaki nam phom vừa với đai sườn cài cúc; Kaki nam slim vải pha cotton; Quần âu baggy nữ đai chun; Quần âu baggy nữ ly xếp hai cúc; Quần âu nữ regular kiểu suông cơ bản; Quần âu nữ suông có đường ly xếp; Quần âu nữ vải dệt thoi dáng ống đứng; Quần dài nữ dáng suông đai liền eo; Quần dài nữ ống suông ly kép dây rút; Quần nam regular bề mặt kiểu denim; ... và 11 sản phẩm khác

### D32. áo màu hồng

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (4): Áo thể thao nữ dệt melange cam hồng; Áo thun tập nữ họa tiết hồng chuyển sắc; Polo cotton nữ sọc hồng phom vừa; Polo nữ melange hồng nẹp phối
- Mức 1 (25): Áo cotton crop nữ có hình in trước ngực; Áo cotton nữ cổ tròn in chữ Mine; Áo thun cotton nữ thiết kế tay liền; Áo thun crop nữ cotton Yoguu; Áo thun gân nữ có họa tiết; Áo thun nữ cổ rộng phom slim; Áo thun nữ dáng suông cổ rộng; Áo thun nữ kiểu cổ leo vải pha cotton; Khoác chống nắng nữ nền nylon; Khoác nylon nữ phong cách thể thao; Polo crop nữ vải pique có hình in; Polo nữ cotton họa tiết phủ thân; ... và 13 sản phẩm khác

### D33. áo thun dưới 100k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (11): Áo cotton trắng nữ hình in Magic; Áo crop nữ cổ mở rộng; Áo tập nam polyester với tay raglan; Áo tập nữ phối mảng lưới; Áo thu đông nữ phom rộng phối kẻ; Áo thun cotton nữ dệt gân dáng ôm; Áo thun cotton nữ thiết kế tay liền; Áo thun crop nữ cotton Yoguu; Áo thun nam be in hình hoạt họa; Áo thun nữ dáng suông cổ rộng; Áo thun nữ in chữ Creative
- Mức 1 (14): Polo crop nữ dáng vừa dệt mắt chim; Polo crop nữ tím than vải Ponte Roma; Polo nam dáng ôm nẹp dây dệt; Polo nam dệt interlock hai mặt; Polo nam họa tiết phom slim; Polo nam thể thao điểm bo phối; Polo nam thể thao nền vải nylon pha; Polo nam thể thao phối cầu vai sau; Polo nam thể thao phối lé bên sườn; Polo nam tổ ong phối bo tương phản; Polo nữ melange hồng nẹp phối; Polo pique nam xanh bo cổ phối; ... và 2 sản phẩm khác

### D34. quần jeans nam dưới 300k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (9): Jeans denim nam kiểu cơ bản phom slim; Jeans denim nam slim hai tông xanh; Jeans nam dáng ôm phối chỉ và mác da; Jeans nam dáng vừa vải pha Coolmax; Jeans nam đen dáng regular; Jeans nam phom vừa với vệt mài xước; Jeans nam slim có đường can túi; Jeans nam slim rách gối có viscose; Quần denim nam dáng vừa tông đen
- Mức 1 (5): Short denim nam dáng suông túi ốp; Short jeans cotton nam cạp chun dáng suông; Short jeans nam tông đen cạp chun; Short jeans nam xanh nhạt gấu xắn; Short nam kiểu denim gấu gập

### D35. polo trên 300k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (3): Polo cotton nữ sọc hồng phom vừa; Polo nam chi tiết dây dệt; Polo nữ cotton họa tiết phủ thân

### D36. áo khoác từ 300k đến 400k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (10): Bomber nam với đường cắt ngang ngực; Khoác chống nắng nữ thân dài; Khoác denim nữ dáng crop xanh; Khoác jeans xanh lửng cho nữ; Khoác nỉ nam khóa kéo tay phối; Khoác nỉ nữ trắng cổ đứng; Khoác nữ đường sọc thể thao; Măng tô đen ngắn phối đai; Măng tô lửng đai thắt cho nữ; Măng tô nữ suông với đai thắt

### D37. polo nữ trắng dưới 150k

Nhóm: gia, mau. Trạng thái: ai-duyet.

- Mức 2 (1): Polo tập nữ nền trắng
- Mức 1 (10): Polo crop nữ vải pique có hình in; Polo nữ cổ phối nền nylon pha; Polo nữ dệt tổ ong in hình hoạt họa; Polo nữ mắt chim bo dệt nổi; Polo nữ mắt chim với họa tiết kẻ; Polo nữ slim hình in ở vai; Polo nữ Việt Nam phom rộng; Polo tập nữ cổ nẹp khóa; Polo thể thao nữ có hình in ở vai; Polo tổ ong nữ hình in trước ngực

### D38. đồ đi chơi mùa hè nam

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (41): Áo cotton nam be in chữ Ohana; Áo cotton nam phom rộng chữ mùa hè; Áo thun cotton nam dáng vừa túi ốp; Áo thun cotton nam họa tiết City Lines; Áo thun cotton nam in Summer Together; Áo thun gân cotton nam màu ngọc lam; Áo thun nam 24H tông trung tính; Áo thun nam be in hình hoạt họa; Áo thun nam cotton in Urban Grid; Áo thun nam gân dọc phom slim; Áo thun nam regular in Dream Team; Áo thun nam trắng in hình phía sau; ... và 29 sản phẩm khác
- Mức 1 (58): Áo ba lỗ nam với đường can ngực; Áo ba lỗ thể thao nam mảng màu phối; Áo chạy nam chữ Run Fast; Áo tập nam chữ Training in thân; Áo tập nam polyester với tay raglan; Áo thun chạy nam in chữ phom ôm; Áo thun nam họa tiết thể thao dáng ôm; Áo thun nam slim phối sườn melange; Áo thun tập họa tiết in gấu ép; Áo thun tập nam kiểu cơ bản; Áo thun tập nam raglan in bên sườn; Áo thun tập nam slim nền vải pha; ... và 46 sản phẩm khác

### D39. áo giữ ấm mùa đông

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (6): Áo thu đông nữ phom rộng phối kẻ; Khoác nỉ nam khóa kéo tay phối; Khoác nỉ nữ trắng cổ đứng; Măng tô đen ngắn phối đai; Măng tô lửng đai thắt cho nữ; Măng tô nữ suông với đai thắt
- Mức 1 (5): Bomber nam với đường cắt ngang ngực; Khoác denim nữ dáng crop xanh; Khoác jeans xanh lửng cho nữ; Khoác nữ đường sọc thể thao; Khoác nylon nữ phong cách thể thao

### D40. mũ lưỡi trai

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (2): Mũ lưỡi trai đen phối lưới; Mũ lưỡi trai polyester thêu Space

### D41. dây nịt

Nhóm: co-dau, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (1): Thắt lưng nâu nam bằng da bò

### D42. áo ba lỗ

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (2): Áo ba lỗ nam với đường can ngực; Áo ba lỗ thể thao nam mảng màu phối

### D43. áo thun họa tiết

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (18): Áo cotton crop nữ có hình in trước ngực; Áo cotton nam be in chữ Ohana; Áo cotton nữ dáng rộng in chủ đề mùa hè; Áo cotton nữ dáng suông in hình gấu; Áo thun cotton nam họa tiết City Lines; Áo thun cotton nam in Summer Together; Áo thun cotton nữ hình hoạt họa cỡ lớn; Áo thun cotton nữ trắng in hoa iris; Áo thun gân nữ có họa tiết; Áo thun nam be in hình hoạt họa; Áo thun nam cotton in Urban Grid; Áo thun nam họa tiết thể thao dáng ôm; ... và 6 sản phẩm khác
- Mức 1 (26): Áo chạy nam chữ Run Fast; Áo cotton compact nữ phom rộng in Club; Áo cotton nam phom rộng chữ mùa hè; Áo cotton nữ cổ tròn in chữ Mine; Áo cotton nữ oversize in Ignite; Áo cotton trắng nữ hình in Magic; Áo tập nam chữ Training in thân; Áo thu đông nữ phom rộng phối kẻ; Áo thun chạy nam in chữ phom ôm; Áo thun nam trắng rộng in chữ; Áo thun nữ đen tay lật in Queen; Áo thun nữ in chữ Creative; ... và 14 sản phẩm khác

### D44. áo phom rộng nữ

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (8): Áo cotton compact nữ phom rộng in Club; Áo cotton nữ dáng rộng in chủ đề mùa hè; Áo cotton nữ oversize in Ignite; Áo thu đông nữ phom rộng phối kẻ; Áo thun nữ phom rộng họa tiết đen trắng; Polo nữ phom rộng sọc ngang nền kem; Polo nữ Việt Nam phom rộng; Sơ mi denim giấy nữ phom rộng

### D45. vai coolmax

Nhóm: khong-dau. Trạng thái: ai-duyet.

- Mức 2 (3): Jeans nam dáng vừa vải pha Coolmax; Jeans nam đen phom regular vải pha Coolmax; Polo nam bo dệt nổi vải Coolmax

### D46. váy liền

Nhóm: khong-ban. Trạng thái: ai-duyet.

Shop không bán: kỳ vọng 0 kết quả.

### D47. đầm dự tiệc

Nhóm: khong-ban. Trạng thái: ai-duyet.

Shop không bán: kỳ vọng 0 kết quả.

### D48. giày thể thao nam

Nhóm: khong-ban. Trạng thái: ai-duyet.

Shop không bán: kỳ vọng 0 kết quả.

### D49. túi xách nữ

Nhóm: khong-ban. Trạng thái: ai-duyet.

Shop không bán: kỳ vọng 0 kết quả.

### D50. đồng hồ đeo tay

Nhóm: khong-ban. Trạng thái: ai-duyet.

Shop không bán: kỳ vọng 0 kết quả.

## Bộ test (30 câu)

### T01. áo polo nữ

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (23): Polo cotton nữ sọc hồng phom vừa; Polo crop nữ dáng vừa dệt mắt chim; Polo crop nữ tím than vải Ponte Roma; Polo crop nữ vải pique có hình in; Polo đỏ nữ tổ ong có mảng phối; Polo mắt chim nữ đen nẹp bo kẻ; Polo nữ cổ phối nền nylon pha; Polo nữ cotton họa tiết phủ thân; Polo nữ crop dệt mắt chim bo phối; Polo nữ dệt tổ ong in hình hoạt họa; Polo nữ mắt chim bo dệt nổi; Polo nữ mắt chim với họa tiết kẻ; ... và 11 sản phẩm khác

### T02. ao thun nu

Nhóm: khong-dau. Trạng thái: ai-duyet.

- Mức 2 (36): Áo cotton compact nữ phom rộng in Club; Áo cotton crop nữ có hình in trước ngực; Áo cotton nữ cổ tròn in chữ Mine; Áo cotton nữ dáng rộng in chủ đề mùa hè; Áo cotton nữ dáng suông in hình gấu; Áo cotton nữ oversize in Ignite; Áo cotton trắng nữ hình in Magic; Áo crop nữ cổ mở rộng; Áo crop nữ dệt gân vải pha cotton; Áo tập nữ phối mảng lưới; Áo thể thao nữ dệt melange cam hồng; Áo thu đông nữ phom rộng phối kẻ; ... và 24 sản phẩm khác
- Mức 1 (23): Polo cotton nữ sọc hồng phom vừa; Polo crop nữ dáng vừa dệt mắt chim; Polo crop nữ tím than vải Ponte Roma; Polo crop nữ vải pique có hình in; Polo đỏ nữ tổ ong có mảng phối; Polo mắt chim nữ đen nẹp bo kẻ; Polo nữ cổ phối nền nylon pha; Polo nữ cotton họa tiết phủ thân; Polo nữ crop dệt mắt chim bo phối; Polo nữ dệt tổ ong in hình hoạt họa; Polo nữ mắt chim bo dệt nổi; Polo nữ mắt chim với họa tiết kẻ; ... và 11 sản phẩm khác

### T03. quần shot nam

Nhóm: chinh-ta. Trạng thái: ai-duyet.

- Mức 2 (23): Short chạy nam dáng 6,5 inch; Short denim nam cạp phối cúc; Short denim nam dáng suông túi ốp; Short jeans cotton nam cạp chun dáng suông; Short jeans nam tông đen cạp chun; Short jeans nam xanh nhạt gấu xắn; Short kaki cotton nam có túi hộp; Short kaki cotton nam dáng ống đứng; Short kaki nam xám hoặc ngọc lam; Short nam be vải đũi cạp chun; Short nam đường chỉ nổi tương phản; Short nam kiểu denim gấu gập; ... và 11 sản phẩm khác

### T04. ao khoat nam

Nhóm: chinh-ta. Trạng thái: ai-duyet.

- Mức 2 (2): Bomber nam với đường cắt ngang ngực; Khoác nỉ nam khóa kéo tay phối

### T05. sơ mi nữ dài tây

Nhóm: chinh-ta. Trạng thái: ai-duyet.

- Mức 2 (23): Sơ mi cotton nữ dài tay phom ôm; Sơ mi cotton nữ dáng regular; Sơ mi cotton thô nữ tay dài; Sơ mi crop nữ với túi ốp; Sơ mi dệt kim nữ tay cài cúc; Sơ mi nữ cổ Đức phối tay voan; Sơ mi nữ cổ Đức vai chờm; Sơ mi nữ cổ tim vai nhún; Sơ mi nữ cổ ve hai chi tiết cổ và túi; Sơ mi nữ dài tay nẹp ẩn; Sơ mi nữ dài tay với đường thêu nẹp; Sơ mi nữ dài tay với nơ hoa; ... và 11 sản phẩm khác

### T06. quan jeans nam ong suong

Nhóm: chinh-ta. Trạng thái: ai-duyet.

- Mức 2 (6): Jeans denim nam ống thẳng tông chàm; Jeans nam dáng vừa vải pha Coolmax; Jeans nam đen dáng regular; Jeans nam đen phom regular vải pha Coolmax; Jeans nam phom vừa với vệt mài xước; Quần denim nam dáng vừa tông đen
- Mức 1 (10): Jeans baggy nam chàm mài xước; Jeans denim nam kiểu cơ bản phom slim; Jeans denim nam slim hai tông xanh; Jeans nam dáng ôm phối chỉ và mác da; Jeans nam dáng slim hai sắc chàm; Jeans nam slim có đường can túi; Jeans nam slim rách gối có viscose; Quần nam regular bề mặt kiểu denim; Short denim nam dáng suông túi ốp; Short jeans cotton nam cạp chun dáng suông

### T07. quần jeans nữ xanh nhạt

Nhóm: co-dau, mau. Trạng thái: ai-duyet.

- Mức 2 (6): Jeans cotton nữ dáng suông nền trơn; Jeans nữ dáng suông cạp chéo; Jeans nữ dáng suông với túi vuông; Jeans nữ ống loe có gấu nhăn; Jeans nữ ống suông có đường can chéo; Jeans nữ regular hai sắc xanh denim
- Mức 1 (1): Short jeans nữ ống suông cạp chéo

### T08. quần jeans nam đen

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (4): Jeans nam dáng ôm phối chỉ và mác da; Jeans nam đen dáng regular; Jeans nam đen phom regular vải pha Coolmax; Quần denim nam dáng vừa tông đen
- Mức 1 (3): Quần nam dáng slim bề mặt kiểu denim; Quần nam regular bề mặt kiểu denim; Short jeans nam tông đen cạp chun

### T09. áo sơ mi nam xanh

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (5): Sơ mi caro nam tay ngắn nền xanh; Sơ mi nam caro ngắn tay tông ghi xanh; Sơ mi nam kẻ xanh tay dài; Sơ mi nam sọc xanh cổ phối; Sơ mi nam xanh dài tay
- Mức 1 (8): Sơ mi nam melange tay ngắn túi ngực; Sơ mi nam polyester tay ngắn; Sơ mi nam tay cộc phối túi; Sơ mi nam tay dài có túi ốp; Sơ mi nam tay dài phom vừa in họa tiết; Sơ mi nam tay ngắn gấu ngang; Sơ mi nam trơn tay dài nền polyester; Sơ mi Oxford nam cổ trụ

### T10. quần tây nam đen

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (1): Quần âu nam đen hoặc tím than cạp linh hoạt
- Mức 1 (7): Quần âu baggy nam ly xếp trước; Quần âu nam classic cạp di động; Quần âu nam gấu ngang mắt cá cạp linh hoạt; Quần âu nam phom slim bảng màu trung tính; Quần tây nam có khóa kéo dài ngang mắt cá; Quần tây nam phom ôm có cạp phối; Quần tây nam slim polyester cạp di động

### T11. áo đỏ

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (1): Polo đỏ nữ tổ ong có mảng phối
- Mức 1 (13): Áo crop nữ dệt gân vải pha cotton; Áo thu đông nữ phom rộng phối kẻ; Áo thun cotton nữ dệt gân dáng ôm; Áo thun crop nữ phom ôm; Áo thun nam regular in Dream Team; Áo thun nữ slim cổ tròn vải pha cotton; Áo thun tập họa tiết in gấu ép; Bomber nam với đường cắt ngang ngực; Polo nữ cổ phối nền nylon pha; Polo nữ melange kiểu cơ bản tay ngắn; Polo tập nữ cổ nẹp khóa; Sơ mi nữ cổ ve hai chi tiết cổ và túi; ... và 1 sản phẩm khác

### T12. polo xám

Nhóm: mau. Trạng thái: ai-duyet.

- Mức 2 (3): Polo nam xám dáng suông Ponte Roma; Polo nam xám với nẹp chéo; Polo tổ ong nam xám tay phối trắng
- Mức 1 (14): Polo nam bo dệt nổi vải Coolmax; Polo nam bo dệt với đường kẻ in; Polo nam chi tiết dây dệt; Polo nam họa tiết lưng phối bo; Polo nam in chữ Everyday Wear; Polo nam nẹp chéo phối màu; Polo nam phom vừa bề mặt waffle; Polo nam thể thao phối cầu vai sau; Polo nam thể thao phối lé bên sườn; Polo nam với họa tiết monogram; Polo thể thao nam đường ép ở cổ; Polo thể thao nam gấu ép đường may; ... và 2 sản phẩm khác

### T13. sơ mi nam dưới 150k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (13): Sơ mi caro nam tay ngắn nền xanh; Sơ mi họa tiết tím than ngắn tay; Sơ mi nam caro ngắn tay tông ghi xanh; Sơ mi nam kẻ tím than có túi ngực; Sơ mi nam kẻ xanh tay dài; Sơ mi nam melange tay ngắn túi ngực; Sơ mi nam sọc xanh cổ phối; Sơ mi nam sợi tre họa tiết nền trắng; Sơ mi nam sợi tre tay ngắn tím than; Sơ mi nam tay ngắn gấu ngang; Sơ mi nam trắng tay dài phối nẹp; Sơ mi Oxford nam cổ trụ; ... và 1 sản phẩm khác

### T14. quần short dưới 100k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (18): Short dạ nữ có đai kim loại; Short denim nam dáng suông túi ốp; Short jeans cotton nam cạp chun dáng suông; Short jeans nam xanh nhạt gấu xắn; Short jeans nữ chiết ly có cúc ở gấu; Short jeans nữ ống suông cạp chéo; Short kaki cotton nam có túi hộp; Short kaki nam xám hoặc ngọc lam; Short nam be vải đũi cạp chun; Short nam kiểu denim gấu gập; Short nam xanh da trời cạp chun; Short nam xanh nhạt có túi chéo; ... và 6 sản phẩm khác

### T15. quần jeans nữ trên 500k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (2): Jeans nữ ống thẳng có đường cắt cúp; Jeans nữ ống thẳng thêu túi sau

### T16. áo giá rẻ dưới 90k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (3): Áo cotton trắng nữ hình in Magic; Áo tập nam polyester với tay raglan; Polo nam thể thao phối cầu vai sau

### T17. áo thun nữ từ 100k đến 150k

Nhóm: gia. Trạng thái: ai-duyet.

- Mức 2 (22): Áo cotton compact nữ phom rộng in Club; Áo cotton crop nữ có hình in trước ngực; Áo cotton nữ cổ tròn in chữ Mine; Áo cotton nữ dáng suông in hình gấu; Áo cotton nữ oversize in Ignite; Áo thể thao nữ dệt melange cam hồng; Áo thun cotton nữ hình hoạt họa cỡ lớn; Áo thun cotton nữ nhiều sắc; Áo thun cotton nữ trắng in hoa iris; Áo thun crop nữ phom ôm; Áo thun gân nữ có họa tiết; Áo thun nữ đen tay lật in Queen; ... và 10 sản phẩm khác
- Mức 1 (17): Polo crop nữ vải pique có hình in; Polo đỏ nữ tổ ong có mảng phối; Polo mắt chim nữ đen nẹp bo kẻ; Polo nữ cổ phối nền nylon pha; Polo nữ crop dệt mắt chim bo phối; Polo nữ dệt tổ ong in hình hoạt họa; Polo nữ mắt chim bo dệt nổi; Polo nữ mắt chim với họa tiết kẻ; Polo nữ melange kiểu cơ bản tay ngắn; Polo nữ phom rộng sọc ngang nền kem; Polo nữ slim hình in ở vai; Polo nữ Việt Nam phom rộng; ... và 5 sản phẩm khác

### T18. áo đi tập cho nam

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (14): Áo ba lỗ nam với đường can ngực; Áo ba lỗ thể thao nam mảng màu phối; Áo chạy nam chữ Run Fast; Áo tập nam chữ Training in thân; Áo tập nam polyester với tay raglan; Áo thun chạy nam in chữ phom ôm; Áo thun nam họa tiết thể thao dáng ôm; Áo thun nam slim phối sườn melange; Áo thun tập họa tiết in gấu ép; Áo thun tập nam kiểu cơ bản; Áo thun tập nam raglan in bên sườn; Áo thun tập nam slim nền vải pha; ... và 2 sản phẩm khác
- Mức 1 (12): Áo thun nam trắng rộng in chữ; Khoác nỉ nam khóa kéo tay phối; Polo nam dáng ôm nẹp dây dệt; Polo nam thể thao điểm bo phối; Polo nam thể thao nền vải nylon pha; Polo nam thể thao phối cầu vai sau; Polo nam thể thao phối lé bên sườn; Polo navy nam có cổ phối và hình in; Polo thể thao nam có đường lé phối; Polo thể thao nam đường ép ở cổ; Polo thể thao nam gấu ép đường may; Polo thể thao nam tím than nẹp phối

### T19. quần mặc đi làm nữ

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (14): Quần âu baggy nữ đai chun; Quần âu baggy nữ ly xếp hai cúc; Quần âu nữ ống côn vải pha elastane; Quần âu nữ regular kiểu suông cơ bản; Quần âu nữ suông có đường ly xếp; Quần âu nữ suông có ly và túi cơi chéo; Quần âu nữ suông nền kẻ nâu; Quần âu nữ vải dệt thoi dáng ống đứng; Quần tây baggy nữ phối thắt lưng; Quần tây nữ be ống loe; Quần tây nữ cạp đôi có đỉa trang trí; Quần tây nữ đen ống suông vải pha; ... và 2 sản phẩm khác
- Mức 1 (3): Quần dài nữ dáng suông đai liền eo; Quần dài nữ loe có chữ dập; Quần dài nữ ống suông ly kép dây rút

### T20. đồ đi học cho nữ

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (60): Áo cotton compact nữ phom rộng in Club; Áo cotton nữ cổ tròn in chữ Mine; Áo cotton nữ dáng rộng in chủ đề mùa hè; Áo cotton nữ dáng suông in hình gấu; Áo cotton nữ oversize in Ignite; Áo cotton trắng nữ hình in Magic; Áo thun cotton nữ dệt gân dáng ôm; Áo thun cotton nữ hình hoạt họa cỡ lớn; Áo thun cotton nữ nhiều sắc; Áo thun cotton nữ thiết kế tay liền; Áo thun cotton nữ trắng in hoa iris; Áo thun gân nữ có họa tiết; ... và 48 sản phẩm khác
- Mức 1 (23): Áo cotton crop nữ có hình in trước ngực; Áo crop nữ cổ mở rộng; Áo crop nữ dệt gân vải pha cotton; Áo thun crop nữ cotton Yoguu; Áo thun crop nữ phom ôm; Baby tee cotton nữ hình in hoạt họa; Khoác denim nữ dáng crop xanh; Khoác jeans xanh lửng cho nữ; Polo crop nữ dáng vừa dệt mắt chim; Polo crop nữ tím than vải Ponte Roma; Polo crop nữ vải pique có hình in; Polo nữ crop dệt mắt chim bo phối; ... và 11 sản phẩm khác

### T21. đồ đi chơi nữ phong cách trẻ trung

Nhóm: dip, y-dinh. Trạng thái: ai-duyet.

- Mức 2 (15): Áo cotton crop nữ có hình in trước ngực; Áo cotton nữ oversize in Ignite; Áo crop gingham nữ tay bồng; Áo crop nữ cổ mở rộng; Áo crop nữ dệt gân vải pha cotton; Áo thun crop nữ cotton Yoguu; Áo thun crop nữ phom ôm; Baby tee cotton nữ hình in hoạt họa; Khoác denim nữ dáng crop xanh; Khoác jeans xanh lửng cho nữ; Polo crop nữ dáng vừa dệt mắt chim; Polo crop nữ tím than vải Ponte Roma; ... và 3 sản phẩm khác
- Mức 1 (17): Áo cotton compact nữ phom rộng in Club; Áo cotton nữ dáng rộng in chủ đề mùa hè; Áo cotton nữ dáng suông in hình gấu; Áo thu đông nữ phom rộng phối kẻ; Áo thun cotton nữ hình hoạt họa cỡ lớn; Áo thun nữ phom rộng họa tiết đen trắng; Jeans hồng nữ cạp cao ống rộng; Polo nữ phom rộng sọc ngang nền kem; Polo nữ Việt Nam phom rộng; Short đen nữ kiểu giả váy; Short jeans nữ chiết ly có cúc ở gấu; Short jeans nữ ống đứng trên gối; ... và 5 sản phẩm khác

### T22. áo sơ mi nữ cổ đức

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (2): Sơ mi nữ cổ Đức phối tay voan; Sơ mi nữ cổ Đức vai chờm

### T23. quần ống suông nữ

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (16): Jeans cotton nữ dáng suông nền trơn; Jeans cotton nữ ống suông cúc sau; Jeans cotton nữ ống suông với cạp chun; Jeans nữ cạp cao ống suông túi chéo; Jeans nữ dáng suông cạp chéo; Jeans nữ dáng suông với túi vuông; Jeans nữ ống suông có đường can chéo; Jeans nữ ống suông vải có rayon; Jeans nữ regular hai sắc xanh denim; Quần âu nữ regular kiểu suông cơ bản; Quần âu nữ suông có đường ly xếp; Quần âu nữ suông có ly và túi cơi chéo; ... và 4 sản phẩm khác
- Mức 1 (8): Jeans hồng nữ cạp cao ống rộng; Jeans nữ chàm ống rộng chiết ly ở cạp; Jeans nữ ống thẳng có đường cắt cúp; Jeans nữ ống thẳng thêu túi sau; Quần âu nữ vải dệt thoi dáng ống đứng; Quần tây nữ ống đứng thắt lưng bản rộng; Quần tây nữ ống thẳng kiểu cơ bản; Short jeans nữ ống suông cạp chéo

### T24. quần ống loe

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (3): Jeans nữ ống loe có gấu nhăn; Quần dài nữ loe có chữ dập; Quần tây nữ be ống loe
- Mức 1 (1): Jeans denim nữ ống vẩy tông xanh

### T25. quần denim

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (31): Jeans baggy nam chàm mài xước; Jeans cotton nữ dáng barrel tông chàm; Jeans cotton nữ dáng suông nền trơn; Jeans cotton nữ ống suông cúc sau; Jeans cotton nữ ống suông với cạp chun; Jeans denim nam kiểu cơ bản phom slim; Jeans denim nam ống thẳng tông chàm; Jeans denim nam slim hai tông xanh; Jeans denim nữ ống vẩy tông xanh; Jeans giấy nữ eo chun dây buộc; Jeans hồng nữ cạp cao ống rộng; Jeans nam dáng ôm phối chỉ và mác da; ... và 19 sản phẩm khác
- Mức 1 (12): Quần nam dáng slim bề mặt kiểu denim; Quần nam regular bề mặt kiểu denim; Short denim nam cạp phối cúc; Short denim nam dáng suông túi ốp; Short jeans cotton nam cạp chun dáng suông; Short jeans nam tông đen cạp chun; Short jeans nam xanh nhạt gấu xắn; Short jeans nữ chiết ly có cúc ở gấu; Short jeans nữ ống đứng trên gối; Short jeans nữ ống suông cạp chéo; Short nam kiểu denim gấu gập; Short nữ kiểu denim có cúc chỉnh cạp

### T26. ao thun cotton nam

Nhóm: khong-dau. Trạng thái: ai-duyet.

- Mức 2 (9): Áo cotton nam be in chữ Ohana; Áo cotton nam phom rộng chữ mùa hè; Áo thun cotton nam dáng vừa túi ốp; Áo thun cotton nam họa tiết City Lines; Áo thun cotton nam in Summer Together; Áo thun gân cotton nam màu ngọc lam; Áo thun nam cotton in Urban Grid; Áo thun nam regular in Dream Team; Áo thun nam trắng rộng in chữ
- Mức 1 (4): Áo thun nam 24H tông trung tính; Áo thun nam be in hình hoạt họa; Áo thun nam gân dọc phom slim; Áo thun nam trắng in hình phía sau

### T27. thắt lưng nam

Nhóm: co-dau. Trạng thái: ai-duyet.

- Mức 2 (1): Thắt lưng nâu nam bằng da bò

### T28. áo dài truyền thống

Nhóm: khong-ban. Trạng thái: ai-duyet.

Shop không bán: kỳ vọng 0 kết quả.

### T29. bikini đồ bơi

Nhóm: khong-ban. Trạng thái: ai-duyet.

Shop không bán: kỳ vọng 0 kết quả.

### T30. vest nam công sở

Nhóm: khong-ban. Trạng thái: ai-duyet.

Shop không bán: kỳ vọng 0 kết quả.

