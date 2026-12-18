"""Bo de thi thuc te doc lap (Golden Benchmark) — KHONG trung lap voi tap huan luyen."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .chatbot_knowledge import get_golden_chat_intents

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

# Cac mau thu nghiem thuc te viet tu nhien, co viet tat, noi giam noi tranh va bay nguoc (Hard Negatives)
GOLDEN_CONTRACTS: list[dict[str, str]] = [
    # SERVICE (6)
    {"label": "SERVICE", "text": "Thỏa thuận cung ứng dịch vụ thiết kế website và vận hành hệ thống cloud giữa Công ty A và đơn vị phát triển phần mềm, thanh toán theo mốc nghiệm thu từng sprint."},
    {"label": "SERVICE", "text": "HĐ tư vấn chiến lược truyền thông, chạy quảng cáo đa nền tảng và báo cáo chỉ số chuyển đổi hàng tháng với mức phí 35tr/tháng."},
    {"label": "SERVICE", "text": "Dịch vụ kiểm toán bảo mật hạ tầng mạng, khắc phục lỗ hổng và trực xử lý sự cố SLA 99.9% trong vòng 1 năm."},
    {"label": "SERVICE", "text": "Hợp đồng gia công lập trình ứng dụng di động iOS/Android, bàn giao source code sau khi nghiệm thu UAT đợt cuối."},
    {"label": "SERVICE", "text": "Đơn vị cung cấp chịu trách nhiệm cử nhân sự triển khai ERP, đào tạo người dùng cuối và bảo trì phần mềm định kỳ."},
    {"label": "SERVICE", "text": "Thỏa thuận dịch vụ kế toán thuế trọn gói hàng quý, lập báo cáo tài chính và đại diện giải trình số liệu với cơ quan thuế."},
    # RENTAL (6)
    {"label": "RENTAL", "text": "Cho thuê lại sàn văn phòng diện tích 85m2 tại tầng 8 tòa nhà Hoàng Thành, giá 22tr/tháng, đặt cọc trước 2 tháng tiền thuê."},
    {"label": "RENTAL", "text": "Hợp đồng thuê căn hộ chung cư để ở lâu dài, tiền phòng đóng đầu tháng, chủ nhà bàn giao đầy đủ nội thất và chìa khóa."},
    {"label": "RENTAL", "text": "Thỏa thuận thuê mặt bằng kinh doanh quán cà phê mặt tiền, thời hạn 36 tháng, hết hạn người thuê trả lại hiện trạng ban đầu."},
    {"label": "RENTAL", "text": "Bên cho thuê giao kho chứa hàng lạnh tại khu công nghiệp cùng hệ thống kệ hàng cho bên thuê sử dụng trong 2 năm."},
    {"label": "RENTAL", "text": "HĐ thuê xe ô tô tự lái theo tháng phục vụ đưa đón chuyên gia, tiền cọc giữ xe 30 triệu đồng hoàn lại khi kết thúc."},
    {"label": "RENTAL", "text": "Thuê phòng trọ khép kín có gác lửng, điện nước tính theo công tơ riêng, thanh toán vào ngày mùng 5 hàng tháng."},
    # LABOR (6)
    {"label": "LABOR", "text": "Tuyển dụng nhân viên kinh doanh toàn thời gian, lương cứng 12tr cộng hoa hồng doanh số, đóng BHXH và BHYT đầy đủ sau thử việc."},
    {"label": "LABOR", "text": "HĐLĐ xác định thời hạn 12 tháng cho vị trí Kỹ sư kiểm thử phần mềm, làm việc 40 giờ mỗi tuần và hưởng 12 ngày phép năm."},
    {"label": "LABOR", "text": "Thỏa thuận thử việc 60 ngày đối với ứng viên Chuyên viên nhân sự, thu nhập trong thời gian thử việc bằng 85% lương chính thức."},
    {"label": "LABOR", "text": "Người lao động cam kết tuân thủ nội quy công ty, chấm công đúng giờ và được hưởng chế độ bảo hiểm thất nghiệp theo luật."},
    {"label": "LABOR", "text": "Phụ lục điều chỉnh bậc lương và phụ cấp ăn trưa cho nhân viên phòng kế toán kể từ kỳ trả lương tháng tới."},
    {"label": "LABOR", "text": "Cam kết làm việc và đào tạo nghề cho thực tập sinh toàn thời gian có trợ cấp hàng tháng và đánh giá cuối kỳ."},
    # NDA (6)
    {"label": "NDA", "text": "Cam kết giữ kín toàn bộ tài liệu kỹ thuật, thuật toán AI, danh sách khách hàng và không tiết lộ ra ngoài khi chưa có văn bản cho phép."},
    {"label": "NDA", "text": "Thỏa thuận không tiết lộ thông tin bảo mật trao đổi trong quá trình thẩm định mua bán sáp nhập doanh nghiệp."},
    {"label": "NDA", "text": "Bên tiếp nhận thông tin mật phải tiêu hủy toàn bộ bản sao dữ liệu nội bộ và xác nhận bằng văn bản khi chấm dứt dự án."},
    {"label": "NDA", "text": "Bí mật kinh doanh và báo cáo tài chính chưa công bố được bảo vệ nghiêm ngặt trong thời hạn 5 năm sau khi hết hợp tác."},
    {"label": "NDA", "text": "Văn bản bảo mật thông tin hai chiều nhằm ngăn chặn việc sao chép mã nguồn hoặc chuyển giao tài liệu cho đối thủ cạnh tranh."},
    {"label": "NDA", "text": "Nghĩa vụ bảo mật áp dụng đối với toàn bộ dữ liệu cá nhân, thông số định giá và kế hoạch kinh doanh mật của bên tiết lộ."},
    # SALES (6)
    {"label": "SALES", "text": "Cung cấp lô hàng 200 bộ máy tính xách tay mới 100% nguyên seal kèm giấy chứng nhận xuất xứ CO/CQ và hóa đơn GTGT."},
    {"label": "SALES", "text": "Hợp đồng mua bán vật liệu xây dựng giao tại chân công trình, kiểm đếm số lượng thực tế theo phiếu xuất kho."},
    {"label": "SALES", "text": "Bên bán chuyển giao quyền sở hữu 10 dây chuyền đóng gói tự động và bảo hành chính hãng 18 tháng cho bên mua."},
    {"label": "SALES", "text": "Đơn đặt mua nguyên liệu nhựa công nghiệp theo lô hàng quý, thanh toán 30% trước khi bốc xếp và 70% khi nhận đủ hàng."},
    {"label": "SALES", "text": "Mua bán thiết bị y tế chuyên dụng kèm lắp đặt chạy thử, đổi mới thiết bị nếu có lỗi từ nhà sản xuất trong 12 tháng."},
    {"label": "SALES", "text": "Thỏa thuận bán buôn lô hàng nông sản đóng bao đạt chuẩn xuất khẩu, giao hàng tại cảng Hải Phòng kèm vận đơn."},
]

GOLDEN_CLAUSES: list[dict[str, str]] = [
    # safe_standard (12 - gom nhieu Hard Negatives co tu nhay cam nhung hop le!)
    {"label": "safe_standard", "text": "Hai bên thống nhất không được tự ý hủy ngang hợp đồng trừ trường hợp báo trước bằng văn bản ít nhất 30 ngày."},
    {"label": "safe_standard", "text": "Nếu vi phạm nghĩa vụ, mức phạt vi phạm tối đa không vượt quá 8% phần nghĩa vụ bị vi phạm theo Luật Thương mại."},
    {"label": "safe_standard", "text": "Chủ nhà chỉ được vào xem tình trạng căn hộ vào ban ngày sau khi hẹn trước người thuê ít nhất 2 ngày."},
    {"label": "safe_standard", "text": "Mọi khoản tiền thanh toán đều thực hiện bằng Đồng Việt Nam chuyển khoản, tuyệt đối không giao dịch bằng USD hay ngoại tệ."},
    {"label": "safe_standard", "text": "Trường hợp phát sinh mâu thuẫn không thương lượng được, hai bên có đầy đủ quyền khởi kiện tại Tòa án nhân dân có thẩm quyền."},
    {"label": "safe_standard", "text": "Chi phí sửa chữa phần mái dột, tường nứt do xuống cấp tự nhiên thuộc trách nhiệm hoàn toàn của bên cho thuê."},
    {"label": "safe_standard", "text": "Nếu bên cho thuê đơn phương lấy lại nhà trước hạn không do lỗi người thuê thì phải trả lại gấp đôi tiền cọc."},
    {"label": "safe_standard", "text": "Các bên cam kết giữ bí mật kinh doanh, ngoại trừ trường hợp phải cung cấp theo yêu cầu hợp pháp của Tòa án hoặc Cơ quan Thuế."},
    {"label": "safe_standard", "text": "Giá thuê giữ ổn định trong 24 tháng đầu; các năm sau chỉ điều chỉnh tối đa 5% nếu có phụ lục đồng ý của cả hai bên."},
    {"label": "safe_standard", "text": "Bản quyền phần mềm nền tảng có sẵn trước dự án vẫn thuộc về bên phát triển; bên mua sở hữu giao diện và cấu hình riêng đã thanh toán."},
    {"label": "safe_standard", "text": "Khi giao sản phẩm, hai bên lập biên bản nghiệm thu trong 5 ngày làm việc theo đúng danh mục tính năng đã chốt."},
    {"label": "safe_standard", "text": "Người ký hợp đồng là Giám đốc công ty (đại diện theo pháp luật) ghi rõ mã số thuế và địa chỉ trụ sở trên ĐKKD."},

    # unfair_termination_penalty (10)
    {"label": "unfair_termination_penalty", "text": "Chủ nhà được quyền chấm dứt cho thuê bất cứ lúc nào thấy cần mà không phải giải thích hay báo trước ngày nào."},
    {"label": "unfair_termination_penalty", "text": "Dù người cho thuê tự ý đòi lại mặt bằng giữa chừng thì số tiền đặt cọc vẫn thuộc về bên cho thuê."},
    {"label": "unfair_termination_penalty", "text": "Bên cung cấp dịch vụ không chịu bất kỳ trách nhiệm bồi thường nào ngay cả khi nhân sự của họ cố ý làm lộ hay phá hủy dữ liệu."},
    {"label": "unfair_termination_penalty", "text": "Nếu khách hàng ngưng dùng giữa chừng thì toàn bộ chi phí đóng trước đều bị mất trắng không hoàn lại một đồng nào."},
    {"label": "unfair_termination_penalty", "text": "Vi phạm nhỏ nhất cũng bị áp dụng mức phạt hợp đồng bằng 25% tổng giá trị gói thầu và bị tịch thu tiền ký quỹ."},
    {"label": "unfair_termination_penalty", "text": "Bên A có toàn quyền xóa bỏ thỏa thuận ngay lập tức không cần thông báo và miễn hoàn trả mọi khoản đã tạm ứng."},
    {"label": "unfair_termination_penalty", "text": "Chế tài phạt vi phạm được tính 15% giá trị hợp đồng cộng dồn mỗi lần nhắc nhở không giới hạn mức trần."},
    {"label": "unfair_termination_penalty", "text": "Người nhận cọc được giữ trọn tiền cọc trong mọi tình huống kể cả khi chính họ không giao được nhà đúng hẹn."},
    {"label": "unfair_termination_penalty", "text": "Trong cả trường hợp thiên tai lũ lụt bất khả kháng, bên thực hiện vẫn phải bồi thường toàn bộ tổn thất không giới hạn."},
    {"label": "unfair_termination_penalty", "text": "Bên sử dụng dịch vụ được đơn phương dừng hợp đồng qua tin nhắn và không cần thanh toán phần việc bên kia đã làm."},

    # unilateral_price_access (10)
    {"label": "unilateral_price_access", "text": "Đơn giá thuê phòng có thể được chủ sở hữu điều chỉnh tăng bất cứ tháng nào tùy theo quyết định riêng của chủ nhà."},
    {"label": "unilateral_price_access", "text": "Chủ nhà giữ chìa khóa dự phòng và có thể mở cửa vào kiểm tra căn hộ kể cả lúc nửa đêm mà khỏi cần báo trước."},
    {"label": "unilateral_price_access", "text": "Người thuê tự bỏ tiền sửa lại toàn bộ phần móng lún, tường chịu lực bị nứt và hệ thống ống nước ngầm trong tường."},
    {"label": "unilateral_price_access", "text": "Bên thuê dịch vụ được quyền giao thêm đầu việc mới ngoài phạm vi ban đầu mà nhà cung cấp không được tính thêm tiền."},
    {"label": "unilateral_price_access", "text": "Mức phí bảo trì hàng tháng có thể tăng thêm 30% bất kỳ lúc nào chỉ bằng thông báo một chiều từ bên bán."},
    {"label": "unilateral_price_access", "text": "Bên mua mặt bằng phải chấp nhận mọi đợt thanh tra đột xuất lúc 2 giờ sáng của ban quản lý không cần hẹn trước."},
    {"label": "unilateral_price_access", "text": "Nếu hệ thống cột dầm hoặc mái tôn của tòa nhà cũ bị sụt hỏng, bên thuê phải tự bỏ kinh phí gia cố lại kết cấu."},
    {"label": "unilateral_price_access", "text": "Chủ đầu tư được tùy nghi thay đổi mức phí dịch vụ lên gấp đôi, nếu không đồng ý khách phải thu dọn trả nhà trong 24 giờ."},
    {"label": "unilateral_price_access", "text": "Người thuê không có quyền từ chối việc bên cho thuê tự ý vào phòng kiểm đếm tài sản bất kể giờ giấc ngày nghỉ."},
    {"label": "unilateral_price_access", "text": "Mọi chi phí nâng cấp kết cấu chịu lực lâu năm của căn nhà đều do bên đang thuê gánh chịu hoàn toàn."},

    # dispute_ip_restriction (10)
    {"label": "dispute_ip_restriction", "text": "Nếu có bất đồng xảy ra, bên thuê chấp nhận kết luận cuối cùng của bên cho thuê và không đưa vụ việc ra Tòa án."},
    {"label": "dispute_ip_restriction", "text": "Hai bên tự dàn xếp nội bộ, bên nhận dịch vụ từ bỏ vĩnh viễn quyền khiếu nại hay khởi kiện tại Tòa án hoặc Trọng tài."},
    {"label": "dispute_ip_restriction", "text": "Mọi bộ thư viện và mã nguồn lõi có sẵn từ trước của nhà thầu mặc nhiên chuyển sang quyền sở hữu của khách hàng khi ký."},
    {"label": "dispute_ip_restriction", "text": "Nhân sự bị cấm làm việc cho bất kỳ doanh nghiệp cùng lĩnh vực nào trên cả nước trong vòng 10 năm mà không có hỗ trợ lương."},
    {"label": "dispute_ip_restriction", "text": "Bên mua không được phép cung cấp hợp đồng cho Cơ quan Thuế hay Tòa án ngay cả khi nhận được lệnh triệu tập hợp lệ."},
    {"label": "dispute_ip_restriction", "text": "Chỉ riêng Giám đốc Công ty A có thẩm quyền phán quyết tranh chấp, Công ty B không được phản đối hoặc khiếu kiện."},
    {"label": "dispute_ip_restriction", "text": "Tài sản trí tuệ phát triển trước khi hợp tác của bên cung cấp tự động thuộc sở hữu vĩnh viễn của bên thuê dịch vụ."},
    {"label": "dispute_ip_restriction", "text": "Cấm đối tác tham gia mọi dự án tương tự trên toàn cầu trong 8 năm sau thanh lý dù không có thỏa thuận đền bù tài chính."},
    {"label": "dispute_ip_restriction", "text": "Bên bán có quyền đơn phương hủy bỏ phán quyết trọng tài nếu nội dung phán quyết bất lợi cho quyền lợi của bên bán."},
    {"label": "dispute_ip_restriction", "text": "Mọi khiếu nại đều bị bác bỏ nếu người thuê nộp đơn lên cơ quan bảo vệ người tiêu dùng hoặc Tòa án nhân dân."},

    # payment_currency_risk (10)
    {"label": "payment_currency_risk", "text": "Khách hàng thanh toán trực tiếp bằng tiền mặt đô la Mỹ USD theo mức giá niêm yết 12.000 USD."},
    {"label": "payment_currency_risk", "text": "Bên mua phải chuyển đủ 100% giá trị hợp đồng 200tr ngay ngày ký và không được hoàn tiền dù hàng không giao đúng hẹn."},
    {"label": "payment_currency_risk", "text": "Bên cung cấp chỉ thu tiền mặt và từ chối xuất hóa đơn tài chính GTGT cho toàn bộ giá trị giao dịch."},
    {"label": "payment_currency_risk", "text": "Bên mua có quyền tạm hoãn chi trả công nợ vô thời hạn mà không phải trả bất cứ khoản lãi chậm thanh toán nào."},
    {"label": "payment_currency_risk", "text": "Trễ hạn chuyển tiền quá 1 ngày bị tính phạt 15% tổng giá trị hợp đồng cho mỗi tuần chậm trễ."},
    {"label": "payment_currency_risk", "text": "Giá dịch vụ tính cố định bằng ngoại tệ EUR và thanh toán thẳng bằng EUR vào tài khoản cá nhân."},
    {"label": "payment_currency_risk", "text": "Thanh toán trước toàn bộ 100% tiền thuê cả năm ngay khi ký, kể cả khi mặt bằng chưa bàn giao kịp cũng không được đòi lại."},
    {"label": "payment_currency_risk", "text": "Không xuất hóa đơn đỏ VAT cho phần chi phí phát sinh dù khách hàng chuyển khoản qua tài khoản công ty."},
    {"label": "payment_currency_risk", "text": "Bên sử dụng dịch vụ được giữ lại 50% tiền nghiệm thu không có thời hạn trả cố định và không chịu lãi phạt chậm trả."},
    {"label": "payment_currency_risk", "text": "Niêm yết đơn giá 800 USD mỗi tháng và bắt buộc trả bằng tiền đô la Mỹ mặt trực tiếp."},

    # missing_verification (10)
    {"label": "missing_verification", "text": "Hai bên sẽ trao đổi miệng sau về mức giá cụ thể và lịch chuyển tiền khi bắt đầu làm việc."},
    {"label": "missing_verification", "text": "Hợp đồng không ghi ngày bàn giao cụ thể cũng như thời điểm kết thúc, bên bán giao lúc nào xong thì báo."},
    {"label": "missing_verification", "text": "Người đại diện ký thay không phải Giám đốc và cũng không cần kẹp theo giấy ủy quyền hợp lệ nào."},
    {"label": "missing_verification", "text": "Phần thông tin các bên không ghi mã số thuế công ty, không có số CCCD hay số tài khoản ngân hàng."},
    {"label": "missing_verification", "text": "Không đặt ra chỉ tiêu đánh giá chất lượng hay biên bản nghiệm thu; bên làm tự coi là hoàn thành."},
    {"label": "missing_verification", "text": "Tiền điện nước và phí quản lý hàng tháng do chủ nhà tự ước chừng báo miệng mà không cần xuất hóa đơn chứng từ."},
    {"label": "missing_verification", "text": "Danh sách thiết bị bàn giao và thông số kỹ thuật sẽ tự thống nhất qua điện thoại sau khi ký văn bản."},
    {"label": "missing_verification", "text": "Không quy định rõ thời điểm hoàn trả tiền đặt cọc hay điều kiện khấu trừ hư hỏng khi trả nhà."},
    {"label": "missing_verification", "text": "Thiếu chữ ký người đại diện pháp luật, thiếu đóng dấu doanh nghiệp và thiếu địa chỉ liên hệ chính thức."},
    {"label": "missing_verification", "text": "Khối lượng công việc ghi đại khái theo cảm tính, không rõ sản phẩm đầu ra hay số ngày hoàn thành."},
]

GOLDEN_OBLIGATIONS: list[dict[str, str]] = [
    # payment (6)
    {"label": "payment", "text": "Khách hàng chuyển khoản đợt 1 tương đương 40% tổng phí (50tr VNĐ) trong vòng 5 ngày sau khi ký hợp đồng."},
    {"label": "payment", "text": "Hàng tháng tiền thuê phòng phải được đóng đủ vào tài khoản ngân hàng của chủ nhà chậm nhất ngày mùng 5."},
    {"label": "payment", "text": "Bên bán phát hành hóa đơn điện tử GTGT hợp lệ trong 3 ngày làm việc sau khi nhận đủ tiền thanh toán."},
    {"label": "payment", "text": "Người thuê đặt cọc trước 30 triệu đồng đảm bảo thực hiện hợp đồng trước khi nhận chìa khóa căn hộ."},
    {"label": "payment", "text": "Thanh toán phần lương tháng và phụ cấp chuyên cần cho nhân sự vào ngày 28 hàng tháng qua ngân hàng."},
    {"label": "payment", "text": "Thực hiện tất toán 100% giá trị công nợ còn lại sau 7 ngày kể từ lúc hai bên ký biên bản quyết toán."},
    # delivery (6)
    {"label": "delivery", "text": "Đội ngũ kỹ thuật bàn giao toàn bộ mã nguồn, tài liệu API và hướng dẫn vận hành cho khách hàng vào ngày 20/08/2026."},
    {"label": "delivery", "text": "Hai bên tổ chức chạy thử nghiệm và lập biên bản nghiệm thu hạng mục hoàn thành trong 10 ngày làm việc."},
    {"label": "delivery", "text": "Nhà cung cấp vận chuyển đủ 100 kiện hàng tới kho Bình Dương và ký phiếu giao nhận trước ngày 15/11/2026."},
    {"label": "delivery", "text": "Chủ nhà bàn giao mặt bằng trống sạch sẽ cùng toàn bộ thẻ từ thang máy vào sáng ngày 01/07/2026."},
    {"label": "delivery", "text": "Hoàn tất lắp đặt hệ thống máy chủ tại phòng data center và bàn giao quyền admin quản trị."},
    {"label": "delivery", "text": "Kiểm đếm số lượng vật tư tại công trường và ký biên bản nghiệm thu giai đoạn 2 đúng tiến độ."},
    # warranty (6)
    {"label": "warranty", "text": "Nhà thầu bảo hành toàn bộ lỗi phần mềm miễn phí trong thời hạn 12 tháng tính từ ngày nghiệm thu."},
    {"label": "warranty", "text": "Định kỳ 3 tháng một lần kỹ sư qua bảo dưỡng hệ thống điều hòa và kiểm tra thiết bị mạng."},
    {"label": "warranty", "text": "Cam kết hỗ trợ kỹ thuật 24/7 và khắc phục lỗi nghiêm trọng trong tối đa 4 giờ kể từ lúc tiếp nhận ticket."},
    {"label": "warranty", "text": "Nếu phát hiện linh kiện hỏng do lỗi sản xuất trong 24 tháng đầu, bên bán đổi mới 1-1 không tính phí."},
    {"label": "warranty", "text": "Cung cấp các bản vá bảo mật và hỗ trợ kỹ thuật từ xa miễn phí suốt thời gian bảo hành 1 năm."},
    {"label": "warranty", "text": "Sửa chữa miễn phí mọi sai sót kỹ thuật phát sinh sau khi bàn giao công trình trong vòng 18 tháng."},
    # renewal (6)
    {"label": "renewal", "text": "Muốn gia hạn hợp đồng thêm 1 năm, bên thuê phải gửi văn bản đề nghị trước ngày hết hạn 30 ngày."},
    {"label": "renewal", "text": "Kết thúc thời gian thuê, hai bên đối chiếu công nợ điện nước và ký biên bản thanh lý trong 7 ngày."},
    {"label": "renewal", "text": "Người thuê hoàn trả nguyên trạng mặt bằng và bàn giao lại chìa khóa vào ngày hết hiệu lực 31/12/2026."},
    {"label": "renewal", "text": "Hợp đồng tự động kéo dài thêm 12 tháng nếu không có thông báo ngừng hợp tác bằng văn bản trước 1 tháng."},
    {"label": "renewal", "text": "Sau khi ký thanh lý và kiểm tra tài sản không hư hại, chủ nhà trả lại đủ tiền cọc cho người thuê."},
    {"label": "renewal", "text": "Bên nào muốn chấm dứt hợp đồng trước thời hạn phải báo bằng văn bản cho bên kia ít nhất 30 ngày."},
    # compliance (6)
    {"label": "compliance", "text": "Phòng nhân sự có trách nhiệm kê khai tăng giảm BHXH, BHYT và quyết toán thuế TNCN đúng hạn hàng tháng."},
    {"label": "compliance", "text": "Hai bên giữ bí mật thông tin tài chính, dữ liệu khách hàng và không tiết lộ cho bất kỳ bên thứ ba nào."},
    {"label": "compliance", "text": "Nhân viên đến làm việc tại tòa nhà phải tuân thủ quy định phòng cháy chữa cháy và nội quy an toàn lao động."},
    {"label": "compliance", "text": "Doanh nghiệp nộp tờ khai thuế GTGT và báo cáo sử dụng hóa đơn định kỳ theo đúng quy định của Luật Thuế."},
    {"label": "compliance", "text": "Bên tiếp nhận cam kết bảo vệ dữ liệu cá nhân người dùng tuân thủ Nghị định bảo vệ dữ liệu cá nhân."},
    {"label": "compliance", "text": "Định kỳ ngày 20 hàng tháng xuất báo cáo tuân thủ an toàn thông tin và bản quyền phần mềm sử dụng."},
    # other_general (6)
    {"label": "other_general", "text": "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM - Độc lập - Tự do - Hạnh phúc."},
    {"label": "other_general", "text": "Văn bản này được in thành hai bản gốc bằng tiếng Việt có giá trị pháp lý như nhau."},
    {"label": "other_general", "text": "Bên A: Công ty TNHH Thương mại Nam Á, trụ sở tại Quận 1, TP. Hồ Chí Minh."},
    {"label": "other_general", "text": "Trong văn bản này, Ngày làm việc được hiểu là từ thứ Hai đến thứ Sáu trừ các ngày nghỉ lễ theo luật."},
    {"label": "other_general", "text": "Mọi chỉnh sửa nội dung phải lập thành phụ lục đính kèm có chữ ký của đại diện hai bên."},
    {"label": "other_general", "text": "Thỏa thuận này thay thế toàn bộ trao đổi email và bản nháp trước đó giữa hai công ty."},
]

# De thi doc lap cho 3 tac vu moi cua LegalFlow (WF07/08, WF10, WF11)
GOLDEN_LAW_DOMAINS: list[dict[str, str]] = [
    # LAO_DONG_TIEN_LUONG (4)
    {"label": "LAO_DONG_TIEN_LUONG", "text": "Hướng dẫn chi trả phụ cấp độc hại, tiền lương làm thêm ngày nghỉ lễ và báo cáo thay đổi nhân sự định kỳ 6 tháng qua Cổng Dịch vụ công."},
    {"label": "LAO_DONG_TIEN_LUONG", "text": "Mức đóng bảo hiểm xã hội bắt buộc, bảo hiểm tai nạn lao động và điều kiện đơn phương nghỉ việc không cần báo trước của người lao động."},
    {"label": "LAO_DONG_TIEN_LUONG", "text": "Quy định thời gian thử việc tối đa 180 ngày đối với người quản lý doanh nghiệp và chế độ thai sản khi tham gia BHXH."},
    {"label": "LAO_DONG_TIEN_LUONG", "text": "Xử phạt vi phạm hành chính khi công ty giữ bản chính văn bằng chứng chỉ hoặc ép người lao động tăng ca quá số giờ quy định."},
    # CONG_NGHE_DU_LIEU (4)
    {"label": "CONG_NGHE_DU_LIEU", "text": "Bên kiểm soát dữ liệu phải xóa bỏ thông tin cá nhân của khách hàng trong 72 giờ kể từ khi nhận được yêu cầu rút lại sự đồng ý."},
    {"label": "CONG_NGHE_DU_LIEU", "text": "Điều kiện công nhận hợp đồng thông minh, chữ ký điện tử chuyên dùng và chứng thư số trên nền tảng giao dịch trực tuyến."},
    {"label": "CONG_NGHE_DU_LIEU", "text": "Trách nhiệm bảo vệ dữ liệu định vị, sinh trắc học và hồ sơ đánh giá tác động chuyển dữ liệu cá nhân xuyên biên giới."},
    {"label": "CONG_NGHE_DU_LIEU", "text": "Ứng dụng phần mềm thu thập dữ liệu hành vi người dùng bắt buộc hiển thị thông báo minh bạch về mục đích xử lý dữ liệu."},
    # THUE_HOA_DON (4)
    {"label": "THUE_HOA_DON", "text": "Bắt buộc xuất hóa đơn điện tử ngay tại thời điểm chuyển giao quyền sở hữu hàng hóa hoặc hoàn thành cung cấp dịch vụ không phân biệt đã thu tiền hay chưa."},
    {"label": "THUE_HOA_DON", "text": "Khoản thanh toán từ 20 triệu đồng trở lên phải chuyển khoản ngân hàng qua tài khoản công ty mới đủ điều kiện khấu trừ thuế GTGT đầu vào."},
    {"label": "THUE_HOA_DON", "text": "Kê khai bổ sung tờ khai thuế thu nhập doanh nghiệp mẫu 03/TNDN và tính tiền chậm nộp 0,03% mỗi ngày trên số tiền thuế thiếu."},
    {"label": "THUE_HOA_DON", "text": "Xử phạt hành vi sử dụng hóa đơn bất hợp pháp để hạch toán chi phí được trừ hoặc chậm nộp hồ sơ quyết toán thuế TNCN."},
    # BAT_DONG_SAN (4)
    {"label": "BAT_DONG_SAN", "text": "Sửa đổi khung bảng giá đất hàng năm, trình tự cấp sổ hồng và điều kiện cho thuê lại quyền sử dụng đất trong khu chế xuất."},
    {"label": "BAT_DONG_SAN", "text": "Sàn giao dịch bất động sản phải niêm yết công khai giấy phép xây dựng và hợp đồng bảo lãnh của ngân hàng thương mại trước khi mở bán."},
    {"label": "BAT_DONG_SAN", "text": "Tranh chấp tiền đặt cọc thuê mặt bằng thương mại và quyền ưu tiên gia hạn hợp đồng thuê nhà ở của bên đang thuê."},
    {"label": "BAT_DONG_SAN", "text": "Quy định về chuyển mục đích sử dụng đất nông nghiệp sang đất thương mại dịch vụ và nghĩa vụ nộp tiền sử dụng đất bổ sung."},
    # THUONG_MAI_DICH_VU (4)
    {"label": "THUONG_MAI_DICH_VU", "text": "Chế tài phạt vi phạm trong hợp đồng cung ứng dịch vụ bưu chính viễn thông bị khống chế tối đa 8% giá trị phần nghĩa vụ vi phạm."},
    {"label": "THUONG_MAI_DICH_VU", "text": "Giao dịch mua bán hàng hóa giữa hai pháp nhân Việt Nam phải ghi giá bằng Đồng Việt Nam; mọi thỏa thuận trả trực tiếp bằng USD đều vô hiệu."},
    {"label": "THUONG_MAI_DICH_VU", "text": "Bên gây thiệt hại chỉ phải bồi thường phần tổn thất thực tế trực tiếp và khoản lợi đáng lẽ được hưởng mà bên bị vi phạm chứng minh được."},
    {"label": "THUONG_MAI_DICH_VU", "text": "Nghĩa vụ giao hàng đúng địa điểm cảng biển, kiểm định chất lượng CO/CQ và quyền cầm giữ tài sản thương mại khi bên mua chậm trả tiền."},
    # DOANH_NGHIEP_DAU_TU (4)
    {"label": "DOANH_NGHIEP_DAU_TU", "text": "Hội đồng quản trị công ty cổ phần phải thông qua hợp đồng có giá trị từ 35% trở lên tổng tài sản ghi trong báo cáo tài chính gần nhất."},
    {"label": "DOANH_NGHIEP_DAU_TU", "text": "Bảo hộ quyền sở hữu công nghiệp đối với nhãn hiệu, bí mật thương mại và cơ chế xử lý hành vi sao chép trái phép phần mềm máy tính."},
    {"label": "DOANH_NGHIEP_DAU_TU", "text": "Nhà đầu tư nước ngoài góp vốn mua trên 50% cổ phần doanh nghiệp kinh doanh ngành nghề có điều kiện phải làm thủ tục đăng ký đầu tư."},
    {"label": "DOANH_NGHIEP_DAU_TU", "text": "Thủ tục thông qua nghị quyết Đại hội đồng cổ đông, thay đổi người đại diện theo pháp luật và đăng ký lại Giấy chứng nhận đăng ký doanh nghiệp."},
]

GOLDEN_COMPLIANCE_CRITERIA: list[dict[str, str]] = [
    {"label": "C01", "text": "Bên A: Công ty CP Công nghệ Hoa Sen, Giấy ĐKKD số 0312456789, MST: 0312456789, trụ sở tại Quận 3, TP.HCM."},
    {"label": "C01", "text": "Ông Nguyễn Minh Đức, căn cước công dân số 001090012345 cấp ngày 10/05/2021, thường trú tại quận Ba Đình, Hà Nội."},
    {"label": "C01", "text": "Thông tin hai bên tham gia giao kết có đầy đủ mã số thuế doanh nghiệp, địa chỉ xuất hóa đơn và số tài khoản ngân hàng."},
    {"label": "C02", "text": "Đại diện ký kết phía Bên B là bà Lê Thu Trang giữ chức vụ Trưởng phòng Mua hàng theo Giấy ủy quyền số 09/2026/UQ-TGĐ."},
    {"label": "C02", "text": "Hợp đồng có chữ ký trực tiếp của Chủ tịch kiêm Tổng Giám đốc (người đại diện theo pháp luật) và đóng dấu tròn công ty."},
    {"label": "C02", "text": "Người đứng tên ký kết không thuộc danh sách đại diện hợp pháp trên ĐKKD và không xuất trình giấy ủy quyền bằng văn bản."},
    {"label": "C03", "text": "Bên B cung cấp dịch vụ xây dựng hệ thống CRM gồm 4 module chính, đào tạo 3 buổi và bàn giao toàn bộ tài liệu kỹ thuật."},
    {"label": "C03", "text": "Đối tượng hợp đồng là lô 50 máy trạm đồ họa mới 100% đáp ứng đúng thông số cấu hình tại Phụ lục kỹ thuật đính kèm."},
    {"label": "C03", "text": "Phạm vi công việc chi tiết bao gồm tư vấn kiến trúc phần mềm, triển khai API kết nối thanh toán và tích hợp ERP."},
    {"label": "C04", "text": "Hai bên lập Hội đồng kiểm tra chạy thử trong 7 ngày làm việc và ký Biên bản nghiệm thu hoàn thành sau khi đạt 100% test case."},
    {"label": "C04", "text": "Việc nghiệm thu hoàn thành từng giai đoạn được xác nhận bằng văn bản có chữ ký của Trưởng dự án hai bên."},
    {"label": "C04", "text": "Sản phẩm chỉ được tính là hoàn tất bàn giao sau khi vượt qua bài kiểm thử UAT và ký biên bản nghiệm thu cuối."},
    {"label": "C05", "text": "Giá trị hợp đồng được niêm yết và chuyển khoản hoàn toàn bằng Đồng Việt Nam (VNĐ), không sử dụng ngoại tệ."},
    {"label": "C05", "text": "Phí dịch vụ hàng tháng cố định bằng 2.500 USD và quy đổi trả bằng tiền mặt đô la Mỹ."},
    {"label": "C05", "text": "Toàn bộ tiền thuê mặt bằng và tiền đặt cọc được thanh toán bằng tiền Việt Nam Đồng qua hệ thống ngân hàng nội địa."},
    {"label": "C06", "text": "Thanh toán chia 2 đợt: 50% khi ký và 50% trong 5 ngày làm việc sau khi nhận đủ hóa đơn điện tử GTGT hợp lệ."},
    {"label": "C06", "text": "Chậm nhất ngày mùng 5 hàng tháng khách hàng chuyển khoản trả phí và nhà cung cấp xuất hóa đơn đỏ VAT đúng ngày thu tiền."},
    {"label": "C06", "text": "Tiến độ giải ngân gắn với hóa đơn tài chính GTGT 8% và chứng từ đề nghị thanh toán từng đợt."},
    {"label": "C07", "text": "Nếu một bên vi phạm nghĩa vụ, mức phạt hợp đồng áp dụng là 6% giá trị phần nghĩa vụ bị vi phạm."},
    {"label": "C07", "text": "Trường hợp giao hàng trễ hẹn quá 3 ngày, bên cung cấp chịu mức phạt vi phạm lên tới 25% tổng giá trị hợp đồng."},
    {"label": "C07", "text": "Mọi chế tài phạt hợp đồng giữa hai doanh nghiệp tuân thủ mức trần tối đa 8% quy định tại Luật Thương mại."},
    {"label": "C08", "text": "Ngoài tiền phạt, bên vi phạm phải bồi thường toàn bộ thiệt hại thực tế trực tiếp phát sinh cho bên bị thiệt hại."},
    {"label": "C08", "text": "Trách nhiệm bồi thường thiệt hại tối đa của nhà thầu không vượt quá 100% tổng phí dịch vụ đã thu trong 12 tháng gần nhất."},
    {"label": "C08", "text": "Bên bán được miễn toàn bộ trách nhiệm bồi thường thiệt hại về mất dữ liệu ngay cả khi lỗi do nhân viên bên bán cố ý."},
    {"label": "C09", "text": "Hai bên cam kết bảo vệ dữ liệu khách hàng, giữ kín bí mật kinh doanh và không tiết lộ thông tin mật trong 3 năm sau thanh lý."},
    {"label": "C09", "text": "Thông tin tài chính, danh sách đối tác và tài liệu kỹ thuật trao đổi qua email được coi là tài liệu mật thuộc phạm vi NDA."},
    {"label": "C09", "text": "Việc xử lý dữ liệu cá nhân người dùng phải đáp ứng đầy đủ quy chuẩn bảo mật theo Nghị định 13/2023/NĐ-CP."},
    {"label": "C10", "text": "Toàn bộ mã nguồn, giao diện và tài liệu thiết kế tạo lập mới cho dự án thuộc quyền sở hữu trí tuệ của khách hàng sau tất toán."},
    {"label": "C10", "text": "Quyền tác giả đối với thư viện phần mềm lõi có sẵn từ trước vẫn thuộc sở hữu riêng của đơn vị phát triển."},
    {"label": "C10", "text": "Nhà cung cấp bảo đảm sản phẩm phần mềm bàn giao không vi phạm bản quyền hay bằng sáng chế của bất kỳ bên thứ ba nào."},
    {"label": "C11", "text": "Trong trường hợp thiên tai, lũ lụt, dịch bệnh hoặc quyết định phong tỏa của cơ quan nhà nước, bên gặp sự cố phải báo trong 5 ngày."},
    {"label": "C11", "text": "Không bên nào bị coi là vi phạm nghĩa vụ tiến độ nếu việc chậm trễ trực tiếp do sự kiện bất khả kháng gây ra."},
    {"label": "C11", "text": "Khi phát sinh hỏa hoạn, chiến tranh hoặc mất điện diện rộng bất khả kháng, hai bên thương lượng gia hạn thời gian thực hiện."},
    {"label": "C12", "text": "Nếu tranh chấp không thể giải quyết bằng thương lượng hòa giải trong 30 ngày, một trong hai bên có quyền khởi kiện tại Tòa án nhân dân."},
    {"label": "C12", "text": "Mọi bất đồng phát sinh từ hợp đồng này sẽ được giải quyết chung thẩm tại Trung tâm Trọng tài Quốc tế Việt Nam (VIAC)."},
    {"label": "C12", "text": "Hai bên tự xử lý mâu thuẫn nội bộ, bên nhận dịch vụ từ bỏ hoàn toàn quyền khiếu nại và khởi kiện ra Tòa án."},
    {"label": "OTHER", "text": "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM - Độc lập - Tự do - Hạnh phúc."},
    {"label": "OTHER", "text": "Văn bản hợp đồng được lập thành 04 bản tiếng Việt có giá trị pháp lý như nhau, mỗi bên lưu giữ 02 bản."},
    {"label": "OTHER", "text": "Thỏa thuận này thay thế toàn bộ các bản ghi nhớ và trao đổi trước khi ký kết chính thức."},
]

GOLDEN_PARTY_ROLES: list[dict[str, str]] = [
    # PARTY_A (8)
    {"label": "PARTY_A", "text": "Bên A chuyển khoản tạm ứng 40% giá trị gói thầu ngay sau khi ký biên bản khởi động dự án."},
    {"label": "PARTY_A", "text": "Bên thuê mặt bằng có nghĩa vụ đóng tiền nhà vào ngày 05 hàng tháng và tự thanh toán hóa đơn điện nước."},
    {"label": "PARTY_A", "text": "Bên sử dụng dịch vụ cung cấp tài khoản test, tài liệu nghiệp vụ và nhân sự đầu mối kiểm thử trước ngày 15/09/2026."},
    {"label": "PARTY_A", "text": "Bên mua hàng thực hiện nghiệm thu số lượng tại kho và tất toán 70% công nợ còn lại trong 7 ngày."},
    {"label": "PARTY_A", "text": "Người sử dụng lao động đóng đủ BHXH, BHYT hàng tháng và trả lương vào ngày 28 hàng tháng."},
    {"label": "PARTY_A", "text": "Chậm nhất 30 ngày trước ngày hết hạn, Bên A gửi văn bản xác nhận nhu cầu gia hạn hợp đồng thêm 1 năm."},
    {"label": "PARTY_A", "text": "Công ty Bên A có trách nhiệm kiểm tra hóa đơn điện tử đầu vào và thực hiện lệnh thanh toán qua ngân hàng."},
    {"label": "PARTY_A", "text": "Nếu muốn chấm dứt hợp đồng sớm, Bên A phải thông báo bằng văn bản và hoàn trả toàn bộ tiền tạm ứng chưa sử dụng."},
    # PARTY_B (8)
    {"label": "PARTY_B", "text": "Bên B bàn giao toàn bộ source code, tài liệu API và đào tạo nhân viên vận hành trước ngày 20/10/2026."},
    {"label": "PARTY_B", "text": "Nhà cung cấp xuất hóa đơn đỏ GTGT hợp lệ cho khách hàng trong vòng 3 ngày làm việc sau khi nhận tiền."},
    {"label": "PARTY_B", "text": "Bên cho thuê chịu hoàn toàn chi phí sửa chữa mái nhà dột, tường nứt kết cấu và hoàn trả tiền cọc khi hết hạn."},
    {"label": "PARTY_B", "text": "Đơn vị bán hàng bảo hành chính hãng 24 tháng và đổi mới 1-1 miễn phí nếu thiết bị lỗi từ nhà sản xuất."},
    {"label": "PARTY_B", "text": "Người lao động cam kết làm việc đúng giờ, giữ bí mật tài liệu nội bộ và bàn giao công việc trước khi nghỉ."},
    {"label": "PARTY_B", "text": "Nhà thầu kỹ thuật trực xử lý sự cố nghiêm trọng 24/7 và bảo dưỡng điều hòa định kỳ mỗi quý một lần."},
    {"label": "PARTY_B", "text": "Bên B giao đủ 200 bộ máy tính kèm CO/CQ tại kho Bình Dương chậm nhất ngày 12/11/2026."},
    {"label": "PARTY_B", "text": "Bên nhận thầu phải khắc phục toàn bộ lỗi phát sinh trong đợt kiểm thử UAT mà không tính thêm chi phí."},
    # BOTH (8)
    {"label": "BOTH", "text": "Hai bên phối hợp tổ chức họp đánh giá tiến độ, kiểm thử chạy thử và cùng ký biên bản nghiệm thu giai đoạn."},
    {"label": "BOTH", "text": "Bên A và Bên B cam kết giữ bí mật kinh doanh, không tiết lộ dữ liệu dự án cho bất kỳ bên thứ ba nào."},
    {"label": "BOTH", "text": "Khi chấm dứt hợp đồng, hai bên cùng đối chiếu công nợ thực tế và ký biên bản thanh lý trong vòng 10 ngày."},
    {"label": "BOTH", "text": "Cả hai bên phải thông báo bằng văn bản trong 5 ngày nếu phát sinh thiên tai lũ lụt bất khả kháng."},
    {"label": "BOTH", "text": "Mọi thay đổi bổ sung điều khoản đều phải được Bên A và Bên B cùng đồng ý ký phụ lục bằng văn bản."},
    {"label": "BOTH", "text": "Các bên có trách nhiệm tuân thủ nghiêm quy định về an toàn lao động, PCCC và bảo vệ dữ liệu cá nhân."},
    {"label": "BOTH", "text": "Trường hợp xảy ra mâu thuẫn, hai bên ưu tiên gặp mặt thương lượng hòa giải trên tinh thần thiện chí."},
    {"label": "BOTH", "text": "Hai bên cùng kiểm đếm bàn giao tài sản hiện trạng mặt bằng và lập biên bản xác nhận có hai chữ ký."},
]

GOLDEN_CLAUSE_SECTIONS: list[dict[str, str]] = [
    {"label": "PARTIES_PREAMBLE", "text": "Bên thuê mặt bằng (Bên B): Công ty TNHH Hải Đăng, MST 0311223344, đại diện là Ông Lê Quốc Bảo."},
    {"label": "PARTIES_PREAMBLE", "text": "Căn cứ nhu cầu hợp tác kinh doanh giữa hai doanh nghiệp có trụ sở tại Hà Nội và Đà Nẵng."},
    {"label": "PARTIES_PREAMBLE", "text": "Đại diện ký kết hợp đồng là Tổng Giám đốc theo Giấy chứng nhận đăng ký doanh nghiệp cấp lần 2."},
    {"label": "SCOPE_DELIVERABLE", "text": "Bên nhận thầu xây dựng hệ thống quản trị kho vận, tích hợp API vận chuyển và bàn giao đầy đủ mã nguồn."},
    {"label": "SCOPE_DELIVERABLE", "text": "Bên A giao cho Bên B sử dụng sàn văn phòng diện tích 150m2 kèm hệ thống điều hòa âm trần và 02 thẻ thang máy."},
    {"label": "SCOPE_DELIVERABLE", "text": "Hàng hóa bàn giao gồm 80 bộ thiết bị máy trạm cấu hình chuẩn kèm chứng nhận xuất xứ CO/CQ."},
    {"label": "PRICE_PAYMENT", "text": "Giá trị hợp đồng trọn gói là 420.000.000 VNĐ, chia 3 kỳ chuyển khoản kèm hóa đơn điện tử GTGT."},
    {"label": "PRICE_PAYMENT", "text": "Người thuê nộp tiền đặt cọc tương đương 2 tháng tiền nhà và thanh toán định kỳ vào ngày mùng 5 hàng tháng."},
    {"label": "PRICE_PAYMENT", "text": "Khoản tạm ứng 40% giá trị đơn hàng được chuyển trong vòng 5 ngày sau khi nhận hồ sơ đề nghị thanh toán."},
    {"label": "ACCEPTANCE_WARRANTY", "text": "Hai bên chạy kiểm thử UAT trong 7 ngày làm việc và lập biên bản nghiệm thu hoàn thành công việc."},
    {"label": "ACCEPTANCE_WARRANTY", "text": "Đơn vị cung cấp bảo hành phần mềm miễn phí 12 tháng và khắc phục sự cố phát sinh trong 24 giờ."},
    {"label": "ACCEPTANCE_WARRANTY", "text": "Thiết bị phần cứng được bảo trì định kỳ 6 tháng một lần và đổi mới nếu có lỗi từ nhà sản xuất."},
    {"label": "DURATION_RENEWAL", "text": "Thời hạn thuê có hiệu lực 36 tháng kể từ ngày bàn giao chìa khóa; hết hạn bên thuê trả lại hiện trạng."},
    {"label": "DURATION_RENEWAL", "text": "Trước khi hết hạn hợp đồng 30 ngày, nếu có nhu cầu gia hạn tiếp hai bên ký phụ lục bằng văn bản."},
    {"label": "DURATION_RENEWAL", "text": "Hợp đồng lao động xác định thời hạn 24 tháng kèm giai đoạn thử việc 60 ngày kể từ ngày nhận việc."},
    {"label": "PENALTY_LIABILITY", "text": "Bên chậm giao hàng chịu mức phạt vi phạm tối đa 8% giá trị phần nghĩa vụ hợp đồng bị chậm."},
    {"label": "PENALTY_LIABILITY", "text": "Nếu gây mất mát dữ liệu hoặc hư hỏng tài sản, bên vi phạm bồi thường toàn bộ thiệt hại thực tế trực tiếp."},
    {"label": "PENALTY_LIABILITY", "text": "Ngoài tiền phạt hợp đồng, bên có lỗi phải đền bù các chi phí khắc phục hợp lý có hóa đơn chứng từ."},
    {"label": "TERMINATION", "text": "Mỗi bên có quyền đơn phương chấm dứt hợp đồng nếu thông báo bằng văn bản cho bên kia trước ít nhất 30 ngày."},
    {"label": "TERMINATION", "text": "Khi thanh lý hợp đồng trước hạn, hai bên đối chiếu công nợ và hoàn trả tiền đặt cọc trong 10 ngày."},
    {"label": "TERMINATION", "text": "Thỏa thuận chấm dứt hiệu lực khi một bên vi phạm nghĩa vụ nghiêm trọng và không sửa chữa sau thông báo nhắc nhở."},
    {"label": "CONFIDENTIALITY_IP", "text": "Hai bên bảo mật tuyệt đối bí mật kinh doanh, tài liệu kỹ thuật và dữ liệu khách hàng trong 3 năm sau thanh lý."},
    {"label": "CONFIDENTIALITY_IP", "text": "Quyền sở hữu trí tuệ và bản quyền tác giả của mã nguồn phát triển riêng thuộc về khách hàng sau tất toán."},
    {"label": "CONFIDENTIALITY_IP", "text": "Việc lưu trữ và xử lý dữ liệu cá nhân người dùng tuân thủ quy định của Nghị định 13/2023/NĐ-CP."},
    {"label": "FORCE_MAJEURE", "text": "Các sự kiện thiên tai, lũ lụt, dịch bệnh, hỏa hoạn hoặc phong tỏa của cơ quan nhà nước là bất khả kháng."},
    {"label": "FORCE_MAJEURE", "text": "Bên gặp sự kiện bất khả kháng được miễn trách nhiệm trễ hạn nếu gửi văn bản thông báo trong 5 ngày."},
    {"label": "FORCE_MAJEURE", "text": "Khi xảy ra sự cố khách quan bất khả kháng, hai bên cùng bàn bạc điều chỉnh tiến độ tương ứng."},
    {"label": "DISPUTE_GENERAL", "text": "Tranh chấp phát sinh ưu tiên thương lượng hòa giải; nếu không thành đưa ra Trọng tài VIAC giải quyết."},
    {"label": "DISPUTE_GENERAL", "text": "Nếu không tự hòa giải được, một trong hai bên có quyền khởi kiện tại Tòa án nhân dân có thẩm quyền."},
    {"label": "DISPUTE_GENERAL", "text": "Hợp đồng lập thành 02 bản gốc bằng tiếng Việt có giá trị pháp lý ngang nhau kể từ ngày ký kết."},
]


def save_golden_eval(output_dir: Path | None = None) -> dict[str, Any]:
    out = Path(output_dir or DATA_DIR)
    out.mkdir(parents=True, exist_ok=True)
    payload = {
        "contracts": GOLDEN_CONTRACTS,
        "clauses": GOLDEN_CLAUSES,
        "obligations": GOLDEN_OBLIGATIONS,
        "law_domains": GOLDEN_LAW_DOMAINS,
        "compliance_criteria": GOLDEN_COMPLIANCE_CRITERIA,
        "party_roles": GOLDEN_PARTY_ROLES,
        "clause_sections": GOLDEN_CLAUSE_SECTIONS,
        "chat_intents": get_golden_chat_intents(),
    }
    target = out / "golden_eval.json"
    target.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {
        "file": str(target),
        "counts": {k: len(v) for k, v in payload.items()},
    }


def run_workflow_benchmark(engine: Any) -> dict[str, Any]:
    """Chay bo kiem thu E2E doc lap cho toan bo 9 luong AI LegalFlow (WF03-WF14)."""
    cases: list[dict[str, Any]] = []

    def _record(wf: str, name: str, passed: bool, detail: str) -> None:
        cases.append({"workflow": wf, "case": name, "passed": bool(passed), "detail": detail})

    # 1. WF03: Bat dong thoi han, chenh lech tien bang chu, phat > 8%, tu bo toa an, va mau thuan xuyen dong
    c_wf03 = (
        "BÊN A: Công ty Alpha, MST: 0101234567.\n"
        "BÊN B: Công ty Beta.\n"
        "Điều 1: Tổng giá trị hợp đồng là 10.000.000 VNĐ.\n"
        "Điều 2: Tổng giá trị hợp đồng là 12.000.000 VNĐ.\n"
        "Điều 3: Phạt chậm tiến độ 20% tổng giá trị hợp đồng.\n"
        "Điều 4: Khi tranh chấp, Bên B từ bỏ quyền khởi kiện tại Tòa án."
    )
    r03 = engine.analyze_risks(c_wf03)
    codes03 = {i.get("rule_code") for i in r03["issues"]}
    _record(
        "WF03",
        "Cross-line contradiction, >8% penalty, missing Bên B MST & waive court",
        {"R10_CROSS_CLAUSE_CONTRADICTION", "R02_PENALTY_OVER_8_PCT", "R04_MISSING_ENTITY_ID", "R08_WAIVE_COURT_RIGHTS"}.issubset(codes03),
        f"rule_codes={sorted(c for c in codes03 if c)}",
    )

    # 2. WF05: Tom tat hop dong + phat hien thong tin thieu
    r05 = engine.summarize_contract(c_wf03, title="HĐ Test WF05")
    _record(
        "WF05",
        "Classify SERVICE/contract, extract amounts & missing info",
        r05["riskLevel"] == "HIGH" and 10_000_000 in r05["extractedEntities"]["amountsVnd"] and len(r05["missingInformation"]) >= 1,
        f"risk={r05['riskLevel']}, missing={len(r05['missingInformation'])}",
    )

    # 3. WF06: So sanh V1 vs V2 phat hien xoa dieu khoan doc quyen + sua gia tri
    v1 = (
        "Điều 1. Giá trị hợp đồng là 45.000.000 VNĐ.\n"
        "Điều 3. Độc quyền: Bên B không được cung cấp dịch vụ tương tự cho đối thủ của Bên A trong 12 tháng.\n"
        "Điều 4. Thanh toán trong vòng 3 ngày."
    )
    v2 = (
        "Điều 1. Giá trị hợp đồng là 95.000.000 VNĐ.\n"
        "Điều 4. Thanh toán trong vòng 15 ngày.\n"
        "Điều 5. Phạt vi phạm tối đa 8%."
    )
    r06 = engine.compare_versions(v1, v2)
    _record(
        "WF06",
        "Detect removed Điều 3 exclusivity & modified value",
        any("Độc quyền" in x for x in r06["removedClauses"]) and any("95,000,000" in m["impact"] or "tăng" in m["impact"].lower() for m in r06["modifiedClauses"]),
        f"removed={len(r06['removedClauses'])}, modified={len(r06['modifiedClauses'])}, risk={r06['riskImpact']}",
    )

    # 4. WF08: Tom tat van ban luat dai (> 60 cau) van trich xuat duoc dieu khoan xu phat o cuoi van ban
    long_filler = "\n".join(f"Điều {idx}: Quy định thủ tục hành chính nội bộ tiêu chuẩn số {idx} áp dụng cho hồ sơ lưu trữ điện tử." for idx in range(2, 72))
    long_law = (
        "NGHỊ ĐỊNH 13/2023/NĐ-CP VỀ BẢO VỆ DỮ LIỆU CÁ NHÂN\n"
        "Điều 1: Quy định chung về bảo vệ dữ liệu cá nhân và trách nhiệm của doanh nghiệp xử lý dữ liệu.\n"
        + long_filler
        + "\nĐiều 72: Doanh nghiệp vi phạm quy định thông báo sự cố chậm quá 72 giờ bị phạt tiền tối đa 5% doanh thu và đình chỉ xử lý dữ liệu."
    )
    r08 = engine.summarize_law(long_law, law_code="13/2023/NĐ-CP", law_title="Bảo vệ Dữ liệu Cá nhân")
    citations_joined = " ".join(k["citation"] for k in r08["keyChanges"])
    _record(
        "WF08",
        "Long-law summarization reaches Điều 72 past first 60 sentences",
        r08["fieldCode"] == "CONG_NGHE_DU_LIEU" and "72" in citations_joined and "5%" in citations_joined,
        f"field={r08['fieldCode']}, picks={len(r08['keyChanges'])}",
    )

    # 5. WF09: Phan tich xung dot luat NĐ 13 voi hop dong thu thap du lieu ca nhan khong bao ve
    c_data = "HỢP ĐỒNG DỊCH VỤ\nBên A thuê Bên B thu thập dữ liệu cá nhân, số CCCD và email người dùng.\nThanh toán bằng VNĐ."
    r09 = engine.analyze_law_impact_on_contract(long_law, c_data, law_code="13/2023/NĐ-CP")
    _record(
        "WF09",
        "Detect personal-data conflict under NĐ 13/2023/NĐ-CP",
        r09["conflictFound"] is True and r09["riskLevel"] == "HIGH",
        f"risk={r09['riskLevel']}, conflict={r09['conflictFound']}",
    )

    # 6. WF10: Multi-line Ben A has MST, Ben B lacks MST (C01 fail) + C12 waive court (fail)
    c_wf10 = (
        "BÊN A: CÔNG TY TNHH ALPHA\nĐịa chỉ: 10 Nguyễn Huệ, TP.HCM\nMã số thuế: 0301234567\nĐại diện: Ông Nguyễn Văn A - Giám đốc\n"
        "BÊN B: CÔNG TY CỔ PHẦN BETA\nĐịa chỉ: 20 Lê Lợi, Hà Nội\nĐại diện: Bà Trần Thị B - Giám đốc\n"
        "Điều 1: Thanh toán bằng VNĐ kèm hóa đơn GTGT.\n"
        "Điều 2: Bên B cam kết từ bỏ quyền khởi kiện tại Tòa án nhân dân."
    )
    r10 = engine.check_compliance(c_wf10)
    by_id10 = {c["criteriaId"]: c["status"] for c in r10["checks"]}
    _record(
        "WF10",
        "Multi-line C01 missing Bên B MST & C12 waived court rights both FAIL",
        by_id10["C01"] in {"fail", "warning"} and by_id10["C12"] == "fail",
        f"C01={by_id10['C01']}, C12={by_id10['C12']}, score={r10['score']}",
    )

    # 7. WF11: Tach nghia vu + thoi han tuong doi/dinh ky + phan vai A/B
    c_wf11 = (
        "Bên A thanh toán phí bảo trì hàng tháng vào ngày 04 trước ngày 15/11/2026.\n"
        "Bên B bảo hành thiết bị trong vòng 12 tháng và khắc phục sự cố trong vòng 24 giờ."
    )
    r11 = engine.extract_obligations(c_wf11, our_side="A")
    obls = r11["obligations"]
    _record(
        "WF11",
        "Extract relative/recurring deadlines and party responsibility",
        len(obls) == 2 and obls[0]["responsibleParty"] == "internal" and obls[1]["responsibleParty"] == "partner" and bool(obls[0].get("deadlines")) and bool(obls[1].get("deadlines")),
        f"count={len(obls)}, deadlines={[o.get('deadlines') for o in obls]}",
    )

    # 8. WF12: Bao cao dieu hanh danh muc hop dong
    r12 = engine.generate_portfolio_report(
        contracts=[{"id": "c1", "title": "HĐ 1"}, {"id": "c2", "title": "HĐ 2"}],
        alerts=[
            {"id": "ALT-1", "severity": "critical", "status": "new", "title": "Mức phạt 20% vượt trần 8%"},
            {"id": "ALT-2", "severity": "warning", "status": "resolved", "title": "Sắp đến hạn gia hạn"},
        ],
    )
    _record(
        "WF12",
        "Portfolio Health Score = 85 & live counts match",
        r12["portfolioStats"]["healthScore"] == 85 and r12["portfolioStats"]["criticalCount"] == 1 and len(r12["actionPlan30Days"]) >= 1,
        f"score={r12['portfolioStats']['healthScore']}, plan={len(r12['actionPlan30Days'])}",
    )

    # 9. WF14: Ra soat to khai ke khai bat buoc (qua han / thieu ho so / san sang)
    r14 = engine.audit_mandatory_declarations([
        {
            "declarationCode": "DEC-GTGT-11",
            "title": "Tờ khai Thuế GTGT Mẫu 01/GTGT",
            "category": "tax",
            "daysRemaining": -2,
            "missingDocs": ["File XML từ HTKK"],
        },
        {
            "declarationCode": "DEC-BHXH-11",
            "title": "Báo tăng lao động BHXH Mẫu D02-LT",
            "category": "insurance",
            "daysRemaining": 10,
            "missingDocs": [],
        },
    ])
    by_dec = {d["declarationCode"]: d for d in r14["auditedDeclarations"]}
    _record(
        "WF14",
        "Audit overdue tax declaration vs ready BHXH declaration",
        by_dec["DEC-GTGT-11"]["riskLevel"] == "CRITICAL" and by_dec["DEC-BHXH-11"]["riskLevel"] == "LOW" and r14["summary"]["overdueCount"] == 1,
        f"summary={r14['summary']}",
    )

    # 10. WF01 + WF02: Chuan hoa & tach cau truc Dieu 1..N + gan nhan section
    sample_doc = (
        "\ufeffHỢP ĐỒNG DỊCH VỤ\n"
        "Bên A: Công ty Alpha, MST: 0101234567\n"
        "Điều 1. Phạm vi: Thiết kế website bán hàng và bàn giao mã nguồn.\n"
        "Điều 2. Thanh toán: Giá thuê hàng tháng là 10.000.000 VNĐ. Đặt cọc 02 tháng tiền thuê bằng 35.000.000 VNĐ."
    )
    r01 = engine.ingest_document(sample_doc, file_name="test.txt")
    r02 = engine.parse_clauses(sample_doc)
    _record(
        "WF01/02",
        "Ingest BOM-free lines & parse Điều 1..2 with ML section tags",
        r01["lineCount"] == 4 and r02["clauseCount"] == 2 and r02["clauses"][1]["sectionType"] == "PRICE_PAYMENT",
        f"clauses={r02['clauseCount']}, sec={[c['sectionType'] for c in r02['clauses']]}",
    )

    # 11. WF03 Extended: Bat R11 (coc 2 thang != 35tr) + R12 (VAT mau thuan) + R13 (ngay het han < ngay bat dau)
    c_math = (
        "BÊN A: Công ty Alpha, MST: 0101234567.\n"
        "BÊN B: Công ty Beta, MST: 0309998881.\n"
        "Điều 1: Giá thuê hàng tháng là 10.000.000 VNĐ đã bao gồm thuế GTGT.\n"
        "Điều 2: Đặt cọc 02 tháng tiền thuê tương đương 35.000.000 VNĐ. Giá trên chưa bao gồm thuế GTGT.\n"
        "Điều 3: Hợp đồng có hiệu lực từ ngày 01/10/2026 và ngày kết thúc là 01/05/2026."
    )
    r03_ext = engine.analyze_risks(c_math)
    codes_ext = {i.get("rule_code") for i in r03_ext["issues"]}
    _record(
        "WF03+",
        "Detect R11 deposit-months mismatch, R12 VAT conflict, R13 end<=start",
        {"R11_DEPOSIT_MONTHS_MISMATCH", "R12_VAT_OR_FEE_CONTRADICTION", "R13_DATE_ORDER_CONFLICT"}.issubset(codes_ext),
        f"rule_codes={sorted(c for c in codes_ext if c)}",
    )

    # 12. WF04: Soan thao mau hop dong chuan & viet lai dieu khoan phat > 8%
    r04_draft = engine.draft_assist(mode="draft", contract_type="SERVICE", party_a="Alpha", party_b="Beta", amount_vnd=150_000_000)
    r04_fix = engine.draft_assist(mode="rewrite", risky_clause="Nếu chậm tiến độ Bên B chịu phạt 25% tổng giá trị hợp đồng.")
    _record(
        "WF04",
        "Draft compliant SERVICE contract & safely rewrite >8% penalty clause",
        "8%" in r04_draft["draftContent"] and "301" in r04_fix["safeRewriteClause"],
        f"draftLines={len(r04_draft['draftContent'].splitlines())}, fixIssue={r04_fix['detectedCategory']}",
    )

    # 13. Scoped In-App Chatbox: tra loi rui ro ben trong hop dong va tu choi cau ngoai pham vi
    r_chat_in = engine.chat_assistant(
        "Điều 3 trong hợp đồng này có lỗi hay rủi ro gì nghiêm trọng nhất?",
        contract_text=c_wf03,
        contract_title="HĐ Test Chat",
    )
    r_chat_out = engine.chat_assistant(
        "Thời tiết hôm nay thế nào và viết giúp tôi code Python sắp xếp mảng?",
        contract_text=c_wf03,
    )
    _record(
        "CHAT",
        "Scoped web chatbox answers contract issues & blocks off-topic prompts",
        r_chat_in["inScope"] and ("20%" in r_chat_in["reply"] or "8%" in r_chat_in["reply"]) and (not r_chat_out["inScope"]) and r_chat_out["intent"] == "OUT_OF_SCOPE",
        f"inIntent={r_chat_in['intent']}, outIntent={r_chat_out['intent']}",
    )

    passed_count = sum(1 for c in cases if c["passed"])
    return {
        "totalCases": len(cases),
        "passedCases": passed_count,
        "passRate": round(passed_count / max(1, len(cases)), 4),
        "cases": cases,
    }


if __name__ == "__main__":
    print(json.dumps(save_golden_eval(), ensure_ascii=False, indent=2))
