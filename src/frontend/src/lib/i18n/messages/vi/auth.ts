// Vietnamese dictionary: namespace 'auth'. Keys are prefixed 'auth.'.
const vi = {
  'auth.guard.loading': 'Đang tải thông tin phiên làm việc...',
  'auth.guard.identityMissing': 'Tài khoản chưa được liên kết với CVAT. Vui lòng liên hệ người quản trị.',
  'auth.guard.noPermission': 'Bạn không có quyền mở chức năng này trong bộ dữ liệu đang chọn.',
  'auth.forbidden.title': '403 - Quyền truy cập bị từ chối',
  'auth.forbidden.defaultReason': 'Bạn không có đủ quyền để truy cập trang này.',
  'auth.forbidden.currentRole': 'Vai trò hiện tại: ',
  'auth.forbidden.required': 'Yêu cầu: ',
  'auth.forbidden.errorCode': 'Mã lỗi: ',
  'auth.forbidden.backHome': 'Quay về Trang chủ',
  'auth.login.headline1': 'Nền tảng',
  'auth.login.headline2': 'Kiểm soát chất lượng',
  'auth.login.headline3': 'gán nhãn',
  'auth.login.title': 'Đăng nhập',
  'auth.login.username': 'Email hoặc tên đăng nhập',
  'auth.login.password': 'Mật khẩu',
  'auth.login.submit': 'Đăng nhập',
  'auth.login.submitting': 'Đang đăng nhập…',
} as const satisfies Record<string, string>;

export default vi;
