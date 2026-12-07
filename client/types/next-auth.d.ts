import type {DefaultSession} from 'next-auth';

type PendingMergeInfo = {
    conflictUserId: string;
    provider: string;
    providerSub: string;
};

declare module 'next-auth' {
    interface Session {
        user: {
            id: string;
            provider: string;
            role?: 'owner' | 'manager' | 'staff';
            storeId?: string;
            onboarded?: boolean;
            termsVersion?: string;
            loginError?: string;
            pendingMerge?: PendingMergeInfo;
            mobileLinkResult?: string;
        } & DefaultSession['user'];
    }
}

declare module 'next-auth/jwt' {
    interface JWT {
        userId?: string;
        provider?: string;
        role?: 'owner' | 'manager' | 'staff';
        storeId?: string;
        preferredStoreId?: string;
        onboarded?: boolean;
        termsVersion?: string;
        loginError?: string;
        pendingMerge?: PendingMergeInfo;
        // 앱 SNS 연결 결과(서명된 linkres 표). 이 토큰은 로그인 세션이 아니다(userId 없음).
        mobileLinkResult?: string;
    }
}
