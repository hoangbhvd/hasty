import { Building2, CalendarDays, Compass, Flame, Grid3x3, Handshake, LayoutDashboard, MessageCircle, Wallet } from "lucide-react";

export type Mode = "host" | "broker";
export type NavItem = {
  href: string; label: string; icon: React.ComponentType<{ className?: string }>; ready: boolean;
  /** Thứ tự trên thanh dưới (mobile). Mục không có `bottom` nằm trong trang "Thêm". */
  bottom?: number;
  badge?: "chat";
};

/**
 * Mục chính là Tổng quan và Lịch (mục có `bottom`); mọi mục khác ẩn trong nút bật "Chức năng khác".
 * Vào app mặc định là Lịch. Trang Booking (/host/bookings, /broker/bookings) tạm ẩn khỏi menu.
 */
export const NAV: Record<Mode, NavItem[]> = {
  host: [
    { href: "/host/overview", label: "Tổng quan", icon: LayoutDashboard, ready: true, bottom: 1 },
    { href: "/host/calendar", label: "Lịch", icon: CalendarDays, ready: true, bottom: 2 },
    { href: "/host/properties", label: "Cơ sở & căn", icon: Building2, ready: true },
    { href: "/host/chat", label: "Chat", icon: MessageCircle, ready: true, badge: "chat" },
    { href: "/host/requests", label: "Tìm gấp", icon: Flame, ready: true },
    { href: "/host/partners", label: "Đối tác", icon: Handshake, ready: true },
    { href: "/host/finance", label: "Tài chính", icon: Wallet, ready: true },
  ],
  broker: [
    { href: "/broker/overview", label: "Tổng quan", icon: LayoutDashboard, ready: true, bottom: 1 },
    { href: "/broker/calendar", label: "Lịch", icon: CalendarDays, ready: true, bottom: 2 },
    { href: "/broker/properties", label: "Homestay", icon: Building2, ready: true },
    { href: "/broker/chat", label: "Chat", icon: MessageCircle, ready: true, badge: "chat" },
    { href: "/broker/availability", label: "Lịch trống", icon: Grid3x3, ready: true },
    // tạm ẩn: "Tìm phòng" (/broker/search) và "Tìm gấp" (/broker/requests)
    { href: "/broker/discover", label: "Tìm cơ sở", icon: Compass, ready: true },
    { href: "/broker/finance", label: "Hoa hồng", icon: Wallet, ready: true },
  ],
};
