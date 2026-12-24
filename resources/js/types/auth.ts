export type User = {
    id: number;
    name: string;
    email: string;
    role: 'participant' | 'admin';
    email_verified_at: string | null;
};

export type Auth = {
    user: User | null;
    canRegister: boolean;
    dashboardUrl: string | null;
};

export type TwoFactorConfigContent = {
    title: string;
    description: string;
    buttonText: string;
};
