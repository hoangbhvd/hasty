import { Building2, CalendarDays, ClipboardList, Compass, Flame, Grid3x3, Handshake, LayoutDashboard, MessageCircle, Search, Wallet } from "lucide-react";

export type Mode = "host" | "broker";
export type NavItem = {
  href: string; label: string; icon: React.ComponentType<{ className?: string }>; ready: boolean;
  /** Thứ tự trên thanh dưới (mobile). Mục không có `bottom` nằm trong trang "Thêm". */
  bottom?: number;
  badge?: "chat";
};

/** Hai chức năng chính là Lịch (theo ngày) và Booking (mục có `bottom`); mọi mục khác ẩn trong nút bật "Chức năng khác". */
export const NAV: Record<Mode, NavItem[]> = {
  host: [
    { href: "/host/calendar", label: "Lịch (theo ngày)", icon: CalendarDays, ready: true, bottom: 1 },
    { href: "/host/bookings", label: "Booking", icon: ClipboardList, ready: true, bottom: 2 },
    { href: "/host", label: "Tổng quan", icon: LayoutDashboard, ready: true },
    { href: "/host/properties", label: "Cơ sở & căn", icon: Building2, ready: true },
    { href: "/host/chat", label: "Chat", icon: MessageCircle, ready: true, badge: "chat" },
    { href: "/host/requests", label: "Tìm gấp", icon: Flame, ready: true },
    { href: "/host/partners", label: "Đối tác", icon: Handshake, ready: true },
    { href: "/host/finance", label: "Tài chính", icon: Wallet, ready: true },
  ],
  broker: [
    { href: "/broker/calendar", label: "Lịch (theo ngày)", icon: CalendarDays, ready: true, bottom: 1 },
    { href: "/broker/bookings", label: "Booking", icon: ClipboardList, ready: true, bottom: 2 },
    { href: "/broker/overview", label: "Tổng quan", icon: LayoutDashboard, ready: true },
    { href: "/broker/search", label: "Tìm phòng", icon: Search, ready: true },
    { href: "/broker/properties", label: "Homestay", icon: Building2, ready: true },
    { href: "/broker/chat", label: "Chat", icon: MessageCircle, ready: true, badge: "chat" },
    { href: "/broker/availability", label: "Lịch trống", icon: Grid3x3, ready: true },
    { href: "/broker/requests", label: "Tìm gấp", icon: Flame, ready: true },
    { href: "/broker/discover", label: "Khám phá", icon: Compass, ready: true },
    { href: "/broker/finance", label: "Hoa hồng", icon: Wallet, ready: true },
  ],
};
