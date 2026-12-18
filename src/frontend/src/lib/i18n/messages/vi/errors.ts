// Vietnamese dictionary: namespace 'errors'. Keys are prefixed 'errors.'.
const vi = {
  'errors.code.VALIDATION_ERROR': 'Dữ liệu không hợp lệ. Vui lòng kiểm tra và thử lại.',
  'errors.code.INVALID_CREDENTIALS': 'Tên đăng nhập hoặc mật khẩu không chính xác.',
  'errors.code.NOT_AUTHENTICATED': 'Phiên đăng nhập đã hết hạn hoặc bạn chưa đăng nhập. Vui lòng đăng nhập lại.',
  'errors.code.FORBIDDEN': 'Bạn không có quyền thực hiện thao tác này.',
  'errors.code.OUT_OF_SCOPE': 'Dataset nằm ngoài phạm vi được cấp quyền của bạn.',
  'errors.code.SELF_REVIEW_FORBIDDEN': 'Bạn không được review annotation do chính mình thực hiện.',
  'errors.code.SAME_REQUESTER_APPROVER': 'Người duyệt phải khác người yêu cầu, kể cả khi dùng tài khoản khác.',
  'errors.code.IDENTITY_MAPPING_MISSING': 'Tài khoản chưa được liên kết với CVAT. Vui lòng liên hệ quản trị viên.',
  'errors.code.NOT_FOUND': 'Không tìm thấy tài nguyên yêu cầu. Vui lòng kiểm tra thông tin và thử lại.',
  'errors.code.LEASE_CONFLICT': 'Quyền giữ frame đã hết hạn hoặc thuộc người khác. Vui lòng tải lại.',
  'errors.code.INVALID_TRANSITION': 'Không thể thực hiện thao tác ở trạng thái hiện tại. Vui lòng tải lại.',
  'errors.code.REVISION_UNCHANGED': 'Bản sửa đổi chưa thay đổi. Vui lòng hoàn tất sửa annotation trước khi thử lại.',
  'errors.code.IDEMPOTENCY_KEY_REUSED': 'Mã yêu cầu đã được dùng với nội dung khác. Vui lòng tải lại và thử lại.',
  'errors.code.SCOPE_BUSY': 'Phạm vi này đang được xử lý. Vui lòng chờ rồi thử lại.',
  'errors.code.ISSUE_EXISTS': 'Issue đã tồn tại cho annotation và rule này. Vui lòng kiểm tra Issue hiện có.',
  'errors.code.BUSINESS_RULE_UNMET': 'Chưa đủ điều kiện thực hiện thao tác. Vui lòng kiểm tra các yêu cầu liên quan.',
  'errors.code.INSUFFICIENT_SAMPLE': 'Chưa đủ mẫu để đánh giá. Vui lòng bổ sung mẫu và thử lại.',
  'errors.code.POLICY_NOT_CONFIGURED': 'Chính sách review chưa được cấu hình. Vui lòng liên hệ quản trị viên.',
  'errors.code.POLICY_VERSION_MISMATCH': 'Phiên bản chính sách không khớp. Vui lòng tải lại và thử lại.',
  'errors.csrf': 'Mã bảo vệ của phiên không hợp lệ hoặc đã bị thay thế (ví dụ do cookie của ứng dụng khác cùng host). Vui lòng tải lại trang và thử lại.',
  'errors.network': 'Không kết nối được máy chủ. Vui lòng thử lại.',
  'errors.fallback': 'Không thể xử lý yêu cầu. Vui lòng thử lại.',
  'errors.server': 'Máy chủ gặp lỗi. Vui lòng thử lại sau.',
  'errors.requestId': 'Mã yêu cầu: {id}',
} as const satisfies Record<string, string>;

export default vi;
