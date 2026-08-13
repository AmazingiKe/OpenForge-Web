
import {
    User, UserRate, Project, Vendor,
    WorkKindCategory, WorkUnit, TimeSpan, WorkTimeLink
} from '@/shared/types';

// ============================================================================
// 0. DICTIONARIES (Refactored V2 - Configurable Departments & Levels & Authorities)
// ============================================================================

// IDs that should not appear in scheduling views by default
export const NON_SCHEDULING_DEPT_IDS = [
    'dept-production',
    'dept-pm',
    'dept-pd',
    'dept-ace'
];




export const THEME_CONFIG = {
    timelineHeaderBg: '#ffffff',
    timelineHeaderText: '#111827',
};

// Helpers
export const parseISO = (dateStr: string) => {
    if (!dateStr) return new Date();
    if (dateStr.includes('T')) {
        return new Date(dateStr);
    }
    const parts = dateStr.split('-');
    if (parts.length === 3) {
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 0, 0, 0, 0);
    }
    const d = new Date(dateStr);
    d.setHours(0, 0, 0, 0);
    return d;
};

// Virtual User ID for Group Tasks
export const VIRTUAL_SHOTS_ID = 'VIRTUAL_SHOTS';

/** 镜头聚合时 code 缺省的归属组标签（项目资金分析 Top 榜按 code 分组用） */
export const UNCODED_SHOT_LABEL = '未编号';

// Mock Data - Updated status, type, vendorType to use new IDs
export const USERS: User[] = [
    { id: 'u1', name: 'Alice', departmentId: 'dept-lighting', levelId: 'SENIOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Alice' },
    { id: 'u2', name: 'Bob', departmentId: 'dept-comp', levelId: 'MID', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Bob' },
    { id: 'u_prod_1', name: 'Producer One', departmentId: 'dept-pm', levelId: 'SENIOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Prod' },
    { id: 'u3', name: 'Liam', departmentId: 'dept-vfx', levelId: 'SENIOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Liam' },
    { id: 'u4', name: 'Emma', departmentId: 'dept-animation', levelId: 'MID', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Emma' },
    { id: 'u5', name: 'Noah', departmentId: 'dept-comp', levelId: 'JUNIOR', isActive: true, typeId: 'INTERN', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Noah' },
    { id: 'u6', name: 'Olivia', departmentId: 'dept-lighting', levelId: 'LEAD', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Olivia' },
    { id: 'u7', name: 'William', departmentId: 'dept-modeling', levelId: 'SENIOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=William' },
    { id: 'u8', name: 'Ava', departmentId: 'dept-art', levelId: 'MID', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Ava' },
    { id: 'u9', name: 'James', departmentId: 'dept-scene', levelId: 'JUNIOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=James' },
    { id: 'u10', name: 'Isabella', departmentId: 'dept-vfx', levelId: 'SUPERVISOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Isabella' },
    { id: 'u11', name: 'Lucas', departmentId: 'dept-animation', levelId: 'SENIOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Lucas' },
    { id: 'u12', name: 'Mia', departmentId: 'dept-comp', levelId: 'LEAD', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Mia' },
    { id: 'u13', name: 'Benjamin', departmentId: 'dept-lighting', levelId: 'MID', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Benjamin' },
    { id: 'u14', name: 'Charlotte', departmentId: 'dept-modeling', levelId: 'JUNIOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Charlotte' },
    { id: 'u15', name: 'Henry', departmentId: 'dept-art', levelId: 'SENIOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Henry' },
    { id: 'u16', name: 'Amelia', departmentId: 'dept-scene', levelId: 'MID', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Amelia' },
    { id: 'u17', name: 'Alexander', departmentId: 'dept-vfx', levelId: 'LEAD', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Alexander' },
    { id: 'u18', name: 'Harper', departmentId: 'dept-animation', levelId: 'JUNIOR', isActive: true, typeId: 'INTERN', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Harper' },
    { id: 'u19', name: 'Michael', departmentId: 'dept-comp', levelId: 'SENIOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Michael' },
    { id: 'u20', name: 'Evelyn', departmentId: 'dept-lighting', levelId: 'MID', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Evelyn' },
    { id: 'u21', name: 'Daniel', departmentId: 'dept-modeling', levelId: 'SUPERVISOR', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Daniel' },
    { id: 'u22', name: 'Abigail', departmentId: 'dept-art', levelId: 'LEAD', isActive: true, typeId: 'FTE', avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Abigail' },
];

export const USER_RATES: UserRate[] = [
    { id: 'ur1', userId: 'u1', rate: 1000, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur2', userId: 'u2', rate: 800, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur_prod_1', userId: 'u_prod_1', rate: 1200, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur3', userId: 'u3', rate: 1100, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur4', userId: 'u4', rate: 850, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur5', userId: 'u5', rate: 400, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur6', userId: 'u6', rate: 1400, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur7', userId: 'u7', rate: 1050, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur8', userId: 'u8', rate: 900, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur9', userId: 'u9', rate: 600, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur10', userId: 'u10', rate: 2000, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur11', userId: 'u11', rate: 1150, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur12', userId: 'u12', rate: 1350, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur13', userId: 'u13', rate: 850, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur14', userId: 'u14', rate: 550, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur15', userId: 'u15', rate: 1250, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur16', userId: 'u16', rate: 800, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur17', userId: 'u17', rate: 1500, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur18', userId: 'u18', rate: 450, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur19', userId: 'u19', rate: 1100, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur20', userId: 'u20', rate: 880, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur21', userId: 'u21', rate: 1900, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
    { id: 'ur22', userId: 'u22', rate: 1450, currency: 'CNY', rateUnit: 'DAY', effectiveFrom: '2023-01-01', isActive: true },
];

export const VENDORS: Vendor[] = [
    // Existing
    { id: 'v1', name: 'External Studio A', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=ESA' },
    { id: 'v2', name: 'Freelancer John', vendorTypeId: 'ONSITE', isActive: true, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=John' },
    // New 20
    { id: 'v3', name: 'Skyline VFX', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=SV', categories: ['FX_3D', 'SIMULATION'] },
    { id: 'v4', name: 'Blue Ocean Arts', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=BO', categories: ['CONCEPT_2D_MOOD', 'CONCEPT_3D_SETTING'] },
    { id: 'v5', name: 'Freelancer Tom', vendorTypeId: 'ONSITE', isActive: true, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Tom', categories: ['ANIMATION'] },
    { id: 'v6', name: 'Vertex Solutions', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=VS', categories: ['CHARACTER_MODEL', 'PROP_MODEL'] },
    { id: 'v7', name: 'Concept King', vendorTypeId: 'ONSITE', isActive: true, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=King', categories: ['CONCEPT_2D_MOOD'] },
    { id: 'v8', name: 'Motion Masters', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=MM', categories: ['ANIMATION', 'LAYOUT'] },
    { id: 'v9', name: 'Render Cloud', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=RC', categories: ['RENDER_ENGINE'] },
    { id: 'v10', name: 'Freelancer Sarah', vendorTypeId: 'ONSITE', isActive: true, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Sarah', categories: ['COMPOSITING'] },
    { id: 'v11', name: 'Pixel Perfect', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=PP', categories: ['COMPOSITING'] },
    { id: 'v12', name: 'Audio Waves', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=AW', categories: ['PRE_PRODUCTION'] },
    { id: 'v13', name: 'Script Doctors', vendorTypeId: 'ONSITE', isActive: true, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Script', categories: ['PRE_PRODUCTION'] },
    { id: 'v14', name: 'Rigging Pro', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=RP', categories: ['RIGGING'] },
    { id: 'v15', name: 'Enviro Gen', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=EG', categories: ['ENVIRONMENT_MODEL', 'ENV_LIGHTING'] },
    { id: 'v16', name: 'Character Lab', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=CL', categories: ['CHARACTER_MODEL'] },
    { id: 'v17', name: 'Freelancer Mike', vendorTypeId: 'ONSITE', isActive: true, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Mike', categories: ['PROP_MODEL'] },
    { id: 'v18', name: 'Final Cut House', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=FC', categories: ['PRE_PRODUCTION'] },
    { id: 'v19', name: 'Color Grade Co', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=CG', categories: ['POST_PRODUCTION'] },
    { id: 'v20', name: 'Freelancer Jenny', vendorTypeId: 'ONSITE', isActive: true, avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Jenny', categories: ['FX_3D'] },
    { id: 'v21', name: 'Mocap Systems', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=MS', categories: ['MOTION_CAPTURE'] },
    { id: 'v22', name: 'VFX Legion', vendorTypeId: 'STUDIO', isActive: true, avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=VL', categories: ['VFX', '28d2170e-e2bf-42e3-aac3-5af828a4f160'] },
];

export const PROJECTS: Project[] = [
    // Existing
    { id: 'p1', name: 'Project Alpha', code: 'PA', isActive: true, budget: 1000000, colorTheme: 'hsl(210, 70%, 50%)', startDate: '2023-01-01', deliveryDate: '2023-12-31', pmLeadIds: ['u_prod_1'] },
    { id: 'p2', name: 'Project Beta', code: 'PB', isActive: true, budget: 500000, colorTheme: 'hsl(120, 70%, 50%)', startDate: '2023-06-01', deliveryDate: '2023-09-30' },
    // New 20
    { id: 'p3', name: 'Project Gamma', code: 'PG', isActive: true, budget: 1200000, colorTheme: 'hsl(340, 70%, 50%)', startDate: '2023-02-15', deliveryDate: '2023-11-30', pmLeadIds: ['u_prod_1'] },
    { id: 'p4', name: 'Project Delta', code: 'PD', isActive: true, budget: 800000, colorTheme: 'hsl(45, 70%, 50%)', startDate: '2023-03-01', deliveryDate: '2023-08-31', pmLeadIds: ['u_prod_1'] },
    { id: 'p5', name: 'Project Epsilon', code: 'PE', isActive: true, budget: 2500000, colorTheme: 'hsl(200, 70%, 50%)', startDate: '2023-01-10', deliveryDate: '2024-06-30', pmLeadIds: ['u_prod_1'] },
    { id: 'p6', name: 'Project Zeta', code: 'PZ', isActive: true, budget: 150000, colorTheme: 'hsl(280, 70%, 50%)', startDate: '2023-05-01', deliveryDate: '2023-07-31' },
    { id: 'p7', name: 'Project Eta', code: 'PH', isActive: true, budget: 3000000, colorTheme: 'hsl(15, 70%, 50%)', startDate: '2023-04-01', deliveryDate: '2024-12-31' },
    { id: 'p8', name: 'Project Theta', code: 'PT', isActive: true, budget: 600000, colorTheme: 'hsl(160, 70%, 50%)', startDate: '2023-07-01', deliveryDate: '2023-10-31' },
    { id: 'p9', name: 'Project Iota', code: 'PI', isActive: true, budget: 900000, colorTheme: 'hsl(220, 70%, 50%)', startDate: '2023-08-15', deliveryDate: '2024-02-28' },
    { id: 'p10', name: 'Project Kappa', code: 'PK', isActive: true, budget: 450000, colorTheme: 'hsl(30, 70%, 50%)', startDate: '2023-09-01', deliveryDate: '2023-12-15' },
    { id: 'p11', name: 'Project Lambda', code: 'PL', isActive: true, budget: 1800000, colorTheme: 'hsl(250, 70%, 50%)', startDate: '2023-01-20', deliveryDate: '2023-09-30' },
    { id: 'p12', name: 'Project Mu', code: 'PM', isActive: true, budget: 750000, colorTheme: 'hsl(90, 70%, 50%)', startDate: '2023-06-15', deliveryDate: '2024-01-31' },
    { id: 'p13', name: 'Project Nu', code: 'PN', isActive: true, budget: 200000, colorTheme: 'hsl(320, 70%, 50%)', startDate: '2023-10-01', deliveryDate: '2023-11-30' },
    { id: 'p14', name: 'Project Xi', code: 'PX', isActive: true, budget: 5000000, colorTheme: 'hsl(190, 70%, 50%)', startDate: '2023-02-01', deliveryDate: '2025-06-30' },
    { id: 'p15', name: 'Project Omicron', code: 'PO', isActive: true, budget: 1100000, colorTheme: 'hsl(60, 70%, 50%)', startDate: '2023-03-20', deliveryDate: '2023-12-31' },
    { id: 'p16', name: 'Project Pi', code: 'PP', isActive: true, budget: 350000, colorTheme: 'hsl(270, 70%, 50%)', startDate: '2023-11-01', deliveryDate: '2024-03-31' },
    { id: 'p17', name: 'Project Rho', code: 'PR', isActive: true, budget: 1300000, colorTheme: 'hsl(10, 70%, 50%)', startDate: '2023-05-10', deliveryDate: '2024-05-10' },
    { id: 'p18', name: 'Project Sigma', code: 'PS', isActive: true, budget: 2200000, colorTheme: 'hsl(140, 70%, 50%)', startDate: '2023-01-05', deliveryDate: '2023-10-15' },
    { id: 'p19', name: 'Project Tau', code: 'Ptau', isActive: true, budget: 400000, colorTheme: 'hsl(300, 70%, 50%)', startDate: '2023-08-01', deliveryDate: '2023-12-31' },
    { id: 'p20', name: 'Project Upsilon', code: 'PU', isActive: true, budget: 1600000, colorTheme: 'hsl(230, 70%, 50%)', startDate: '2023-04-15', deliveryDate: '2024-04-15' },
    { id: 'p21', name: 'Project Phi', code: 'PF', isActive: true, budget: 700000, colorTheme: 'hsl(50, 70%, 50%)', startDate: '2023-09-15', deliveryDate: '2024-06-30' },
    { id: 'p22', name: 'Project Chi', code: 'PC', isActive: true, budget: 950000, colorTheme: 'hsl(180, 70%, 50%)', startDate: '2023-02-28', deliveryDate: '2023-11-30' },
];

export const INITIAL_FAVORITES: string[] = ['p1'];

// ============================================================================
// TASK SYSTEM V2 MOCK DATA
// ============================================================================

/** 业务分类 Mock */
export const WORK_KIND_CATEGORIES: WorkKindCategory[] = [
    {
        id: 'wk-production',
        name: '制作类',
        code: 'PRODUCTION',
        parentId: null,
        isGroup: false,
        materializedPath: 'wk-production',
        depth: 0,
        sort: 1,
        detailTableCode: 'PRODUCTION',
        requiresTimeSpan: true,
        allowsTimeSpan: true,
        requiresProject: true,
        requiresAssignee: true,
        isBillable: true,
        isSystem: true,
        isActive: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
    },
    {
        id: 'wk-outsource',
        name: '外包',
        code: 'OUTSOURCE',
        parentId: null,
        isGroup: false,
        materializedPath: 'wk-outsource',
        depth: 0,
        sort: 2,
        detailTableCode: 'OUTSOURCE',
        requiresTimeSpan: true,
        allowsTimeSpan: true,
        requiresProject: true,
        requiresAssignee: false,
        isBillable: true,
        isSystem: true,
        isActive: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
    },
    {
        id: 'wk-internal',
        name: '内部事务',
        code: 'INTERNAL',
        parentId: null,
        isGroup: false,
        materializedPath: 'wk-internal',
        depth: 0,
        sort: 3,
        detailTableCode: 'INTERNAL',
        requiresTimeSpan: false,
        allowsTimeSpan: true,
        requiresProject: false,
        requiresAssignee: true,
        isBillable: false,
        isSystem: true,
        isActive: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
    },
    {
        id: 'wk-extra',
        name: '额外开支',
        code: 'EXTRA',
        parentId: null,
        isGroup: false,
        materializedPath: 'wk-extra',
        depth: 0,
        sort: 4,
        detailTableCode: 'EXTRA',
        requiresTimeSpan: false,
        allowsTimeSpan: false,
        requiresProject: true,
        requiresAssignee: false,
        isBillable: true,
        isSystem: true,
        isActive: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
    },
    // Legacy categories for backwards compatibility
    {
        id: 'wk-shot',
        name: '镜头制作',
        code: 'SHOT_VFX',
        parentId: null,
        isGroup: false,
        materializedPath: 'wk-shot',
        depth: 0,
        sort: 5,
        detailTableCode: 'PRODUCTION',
        requiresTimeSpan: true,
        allowsTimeSpan: true,
        requiresProject: true,
        requiresAssignee: true,
        isBillable: true,
        isSystem: true,
        isActive: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
    },
    {
        id: 'wk-meeting',
        name: '内部会议',
        code: 'MEETING_INTERNAL',
        parentId: null,
        isGroup: false,
        materializedPath: 'wk-meeting',
        depth: 0,
        sort: 6,
        detailTableCode: 'INTERNAL',
        requiresTimeSpan: true,
        allowsTimeSpan: true,
        requiresProject: false,
        requiresAssignee: true,
        isBillable: false,
        isSystem: true,
        isActive: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z'
    }
];

/** 业务单元 Mock (去时间化) */
export const WORK_UNITS: WorkUnit[] = [
    {
        id: 'wu-001',
        name: 'SC01_Shot010 动画调整',
        workKindId: 'wk-shot',
        statusId: 'WORK_IN_PROGRESS',
        projectId: 'p1',
        ownerId: 'u_prod_1',
        assigneeId: 'u1',
        isActive: true,
        createdAt: '2026-01-15T10:00:00Z',
        updatedAt: '2026-01-15T10:00:00Z'
    },
    {
        id: 'wu-002',
        name: '项目周会',
        workKindId: 'wk-meeting',
        statusId: 'DONE',
        projectId: 'p1',
        ownerId: 'u_prod_1',
        assigneeId: 'u2',
        isActive: true,
        createdAt: '2026-01-16T09:00:00Z',
        updatedAt: '2026-01-16T09:00:00Z'
    }
];

/** 时间跨度 Mock (纯物理时间) */
export const TIME_SPANS: TimeSpan[] = [
    {
        id: 'ts-001',
        startAt: '2026-01-20T09:00:00Z',
        endAt: '2026-01-20T18:00:00Z',
        isActive: true,
        createdAt: '2026-01-15T10:00:00Z',
        updatedAt: '2026-01-15T10:00:00Z'
    },
    {
        id: 'ts-002',
        startAt: '2026-01-21T10:00:00Z',
        endAt: '2026-01-21T11:00:00Z',
        isActive: true,
        createdAt: '2026-01-16T09:00:00Z',
        updatedAt: '2026-01-16T09:00:00Z'
    }
];

/** 投影关联 Mock (映) */
export const WORK_TIME_LINKS: WorkTimeLink[] = [
    {
        id: 'wtl-001',
        workUnitId: 'wu-001',
        timeSpanId: 'ts-001',
        isActive: true,
        createdAt: '2026-01-15T10:05:00Z',
        updatedAt: '2026-01-15T10:05:00Z'
    },
    {
        id: 'wtl-002',
        workUnitId: 'wu-002',
        timeSpanId: 'ts-002',
        isActive: true,
        createdAt: '2026-01-16T09:05:00Z',
        updatedAt: '2026-01-16T09:05:00Z'
    }
];

export const START_OF_WEEK = new Date();
export const TODAY = new Date();

export const getRateForDate = (resource: User | Vendor, date: string | Date, userRates: UserRate[] = []): number => {
    // Check if it's a Vendor (check for vendorTypeId)
    if ('vendorTypeId' in resource) {
        return 0; // Salary removed from Vendor entity.
    }

    // It is a User
    const user = resource as User;
    const targetDate = typeof date === 'string' ? parseISO(date) : date;

    // Fallback to imported USER_RATES if no userRates passed (for mock data scenarios)
    const ratesSource = userRates.length > 0 ? userRates : USER_RATES;

    // Find applicable rate in userRates
    // Sort by effectiveFrom desc
    const rates = ratesSource.filter(r => r.userId === user.id).sort((a, b) => new Date(b.effectiveFrom).getTime() - new Date(a.effectiveFrom).getTime());

    const applicable = rates.find(r => {
        const from = new Date(r.effectiveFrom);
        if (targetDate < from) return false;
        if (r.effectiveTo) {
            const to = new Date(r.effectiveTo);
            if (targetDate > to) return false;
        }
        return true;
    });

    return applicable ? applicable.rate : 0;
};
