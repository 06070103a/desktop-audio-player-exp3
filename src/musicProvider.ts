import { openUrl } from '@tauri-apps/plugin-opener';

export type ProviderMode = 'official-handoff' | 'official-mobile-sdk';

export interface ExternalMusicProvider {
    readonly id: 'netease-cloud-music';
    readonly mode: ProviderMode;
    readonly officialUrl: string;
    open(): Promise<void>;
}

/**
 * Compliant fallback until official mobile SDK credentials are approved.
 * Replace this adapter with an official SDK bridge; keep credentials out of React.
 */
export const neteaseProvider: ExternalMusicProvider = {
    id: 'netease-cloud-music',
    mode: 'official-handoff',
    officialUrl: 'https://music.163.com/',
    open() {
        return openUrl(this.officialUrl);
    },
};
