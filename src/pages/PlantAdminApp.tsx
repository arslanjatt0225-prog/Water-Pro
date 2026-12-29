import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  Building,
  LayoutDashboard,
  Receipt,
  Settings,
  ShoppingCart,
  Truck,
  User as UserIcon,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { AppShell, type NavItem } from '../components/AppShell';
import { CustomersPage, DeliveriesPage, InventoryPage, PlantDashboard, POSPage, RidersPage } from './PlantCoreModules';
import { AccountingPage, EmployeesPage, ExpensesPage, PlantNotificationsPage, PlantSettingsPage, ReportsPage, SuppliersPage } from './PlantAdminModules';
import { ProfilePage } from './ProfilePage';
import type { AuthSession } from './AuthPage';

const ALL_PLANT_NAV: Array<NavItem & { perm?: string }> = [
  { key: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, perm: 'view_dashboard' },
  { key: 'pos', label: 'POS & Counter Sales', shortLabel: 'POS', icon: ShoppingCart, perm: 'create_sales' },
  { key: 'customers', label: 'Customers', shortLabel: 'Clients', icon: Users, perm: 'manage_customers' },
  { key: 'deliveries', label: 'Orders & Deliveries', shortLabel: 'Orders', icon: Truck, perm: 'manage_deliveries' },
  { key: 'riders', label: 'Riders & Reconcile', icon: Truck, perm: 'manage_riders' },
  { key: 'inventory', label: 'Inventory', shortLabel: 'Stock', icon: Boxes, perm: 'manage_inventory' },
  { key: 'expenses', label: 'Expenses', icon: Receipt, perm: 'manage_expenses' },
  { key: 'employees', label: 'Employees & Payroll', icon: UserPlus, perm: 'manage_employees' },
  { key: 'suppliers', label: 'Suppliers', icon: Building, perm: 'manage_suppliers' },
  { key: 'accounting', label: 'Accounting', icon: Wallet, perm: 'manage_accounting' },
  { key: 'reports', label: 'Reports & Exports', shortLabel: 'Reports', icon: BarChart3, perm: 'view_reports' },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'settings', label: 'Settings', icon: Settings, perm: 'manage_settings' },
  { key: 'profile', label: 'My Profile', icon: UserIcon },
];

export function PlantAdminApp({
  session,
  onSessionUpdate,
  onLogout,
}: {
  session: AuthSession;
  onSessionUpdate: (data: any) => void;
  onLogout: () => void;
}) {
  const isOwner = session.user.role === 'plant_admin';
  const navItems = ALL_PLANT_NAV.filter((n) => !n.perm || isOwner || session.user.permissions.includes(n.perm));
  const [active, setActive] = useState(navItems[0]?.key || 'profile');
  const [search, setSearch] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    apiFetch<any[]>('/api/plant/notifications')
      .then((rows) => setUnreadCount(rows.filter((r) => !r.is_read).length))
      .catch(() => {});
  }, [active]);

  return (
    <AppShell
      brandTitle="WaterPro"
      panelSubtitle="Plant Panel"
      sidebarTagline={'Clean Water\nHealthy Life'}
      workspaceLabel={session.plant?.name || 'Water Plant'}
      user={session.user}
      navItems={navItems}
      mobileNavKeys={['dashboard', 'deliveries', 'pos', 'inventory']}
      activeKey={active}
      onSelect={setActive}
      onLogout={onLogout}
      unreadCount={unreadCount}
      onOpenNotifications={() => setActive('notifications')}
      searchValue={search}
      onSearchChange={setSearch}
    >
      {active === 'dashboard' && <PlantDashboard onNavigate={setActive} userName={session.user.name} />}
      {active === 'pos' && <POSPage plant={session.plant} />}
      {active === 'customers' && <CustomersPage search={search} />}
      {active === 'deliveries' && <DeliveriesPage />}
      {active === 'riders' && <RidersPage />}
      {active === 'inventory' && <InventoryPage />}
      {active === 'expenses' && <ExpensesPage />}
      {active === 'employees' && <EmployeesPage />}
      {active === 'suppliers' && <SuppliersPage />}
      {active === 'accounting' && <AccountingPage />}
      {active === 'reports' && <ReportsPage />}
      {active === 'notifications' && <PlantNotificationsPage onReadChange={setUnreadCount} />}
      {active === 'settings' && (
        <PlantSettingsPage onPlantUpdated={(p) => onSessionUpdate({ ...session, plant: p })} />
      )}
      {active === 'profile' && <ProfilePage user={session.user} onUpdated={(d) => onSessionUpdate({ ...session, ...d })} />}
    </AppShell>
  );
}
