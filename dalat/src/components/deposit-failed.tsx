export function DepositFailed() {
  return (
    <p role="alert" className="mb-4 max-w-3xl rounded border border-black bg-status-holding p-3 text-sm">
      Booking đã tạo nhưng có lỗi khi ghi tiền cọc. Mở mục <b>Thu tiền, cọc</b> để kiểm tra, chưa thấy thì ghi lại.
    </p>
  );
}
