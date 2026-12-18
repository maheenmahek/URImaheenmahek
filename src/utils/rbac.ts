import type { AppSection, UserRole } from '../types/rescuesync.ts';

export interface RolePermissions {
  sections: AppSection[];
  canManageAmbulances: boolean;
  canDeleteAmbulances: boolean;
  canManageInventory: boolean;
  canDeleteInventory: boolean;
  canVerifyInventory: boolean;
  canResolveDiscrepancies: boolean;
  canRequestReplenishment: boolean;
  canApproveReplenishment: boolean;
  canConfigureReadiness: boolean;
  canResetDemo: boolean;
}

const ALL_SECTIONS: AppSection[] = [
  'dashboard',
  'ambulances',
  'inventory',
  'qr',
  'verification',
  'replenishment',
  'insights',
  'reports',
  'notifications',
  'settings',
];

export function getRolePermissions(role: UserRole): RolePermissions {
  switch (role) {
    case 'Administrator':
      return {
        sections: ALL_SECTIONS,
        canManageAmbulances: true,
        canDeleteAmbulances: true,
        canManageInventory: true,
        canDeleteInventory: true,
        canVerifyInventory: true,
        canResolveDiscrepancies: true,
        canRequestReplenishment: true,
        canApproveReplenishment: true,
        canConfigureReadiness: true,
        canResetDemo: true,
      };
    case 'Ambulance Manager':
      return {
        sections: [
          'dashboard',
          'ambulances',
          'inventory',
          'qr',
          'verification',
          'replenishment',
          'insights',
          'reports',
          'notifications',
          'settings',
        ],
        canManageAmbulances: true,
        canDeleteAmbulances: true,
        canManageInventory: true,
        canDeleteInventory: false,
        canVerifyInventory: true,
        canResolveDiscrepancies: true,
        canRequestReplenishment: true,
        canApproveReplenishment: false,
        canConfigureReadiness: false,
        canResetDemo: false,
      };
    case 'Inventory Manager':
      return {
        sections: [
          'dashboard',
          'ambulances',
          'inventory',
          'qr',
          'verification',
          'replenishment',
          'insights',
          'reports',
          'notifications',
          'settings',
        ],
        canManageAmbulances: false,
        canDeleteAmbulances: false,
        canManageInventory: true,
        canDeleteInventory: true,
        canVerifyInventory: true,
        canResolveDiscrepancies: true,
        canRequestReplenishment: true,
        canApproveReplenishment: true,
        canConfigureReadiness: false,
        canResetDemo: false,
      };
    case 'Emergency Medical Technician (EMT)':
      return {
        sections: [
          'dashboard',
          'ambulances',
          'inventory',
          'qr',
          'verification',
          'replenishment',
          'notifications',
          'settings',
        ],
        canManageAmbulances: false,
        canDeleteAmbulances: false,
        canManageInventory: false,
        canDeleteInventory: false,
        canVerifyInventory: true,
        canResolveDiscrepancies: false,
        canRequestReplenishment: true,
        canApproveReplenishment: false,
        canConfigureReadiness: false,
        canResetDemo: false,
      };
  }
}
