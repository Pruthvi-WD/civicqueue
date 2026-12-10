import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Volume2, VolumeX, Radio } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useSocket } from '../contexts/SocketContext';

export const LiveQueuePage: React.FC = () => {
  const { t, pickLocalized } = useLanguage();
  const { queueSnapshot, latestOled, connected } = useSocket();
  const [audioEnabled, setAudioEnabled] = useState(false);
  const lastSpokenRef = useRef<string | null>(null);

  const speakAnnouncement = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-IN';
    utter.rate = 0.94;
    window.speechSynthesis.speak(utter);
  };

  useEffect(() => {
    if (!audioEnabled || !latestOled?.announcementText) return;
    const signature = `${latestOled.tokenNumber}:${latestOled.counterNumber}:${latestOled.timestamp || ''}`;
    if (lastSpokenRef.current === signature) return;
    lastSpokenRef.current = signature;
    speakAnnouncement(latestOled.announcementText);
  }, [audioEnabled, latestOled]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D3DFEE] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1A2639] tracking-tight">
            {t('queue.boardTitle')}
          </h1>
          <p className="text-sm text-[#4A5B73] mt-1">{t('queue.boardSubtitle')}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-mono font-semibold px-2.5 py-1.5 rounded border ${
              connected
                ? 'bg-[#E9F6F0] text-[#165941] border-[#C6E5D7]'
                : 'bg-[#FDF6E4] text-[#5C410A] border-[#EAD7A4]'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            {connected ? 'SOCKET.IO LIVE' : 'CONNECTING'}
          </span>

          <button
            type="button"
            onClick={() => setAudioEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
              audioEnabled
                ? 'bg-[#162B4D] text-white border-[#162B4D]'
                : 'bg-white text-[#1A2639] border-[#D3DFEE] hover:bg-[#EBF2FC]'
            }`}
          >
            {audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{audioEnabled ? t('queue.audioEnabled') : t('queue.enableAudio')}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Now Serving Counters + Hardware ESP32 OLED Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-lg text-[#1A2639]">
              {t('queue.nowServing')}
            </h2>
            <span className="text-xs font-mono text-[#4A5B73]">{queueSnapshot?.date}</span>
          </div>

          {queueSnapshot?.nowServing && queueSnapshot.nowServing.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {queueSnapshot.nowServing.map((tok) => (
                <div
                  key={tok.id}
                  className="p-4 rounded-lg border border-[#C2D4EC] bg-[#EBF2FC]/75 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#3B3766]">
                      {pickLocalized(tok as unknown as Record<string, unknown>, 'dept_name')}
                    </div>
                    <div className="font-mono text-2xl font-bold text-[#162B4D] mt-0.5">
                      {tok.token_number}
                    </div>
                    <div className="text-xs text-[#4A5B73] mt-1">
                      {pickLocalized(tok as unknown as Record<string, unknown>, 'service_name')}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] uppercase tracking-wider text-[#4A5B73] font-semibold">
                      Counter
                    </div>
                    <div className="font-mono text-2xl font-bold text-[#165941]">
                      {tok.counter_number || '01'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-[#4A5B73] border border-dashed border-[#D3DFEE] rounded-lg">
              {t('queue.noServing')}
            </div>
          )}

          {/* Waiting Queue Table */}
          <div className="pt-4 border-t border-[#D3DFEE] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[#1A2639]">
                {t('queue.waitingList')} ({queueSnapshot?.waiting.length ?? 0})
              </h3>
              <span className="text-xs text-[#4A5B73]">
                Priority Policy: Max {queueSnapshot?.policy.maxConsecutivePriorityCalls ?? 2} priority / 1 general rotation
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#D3DFEE] text-xs text-[#4A5B73] uppercase">
                    <th className="py-2 pr-3 font-semibold">{t('citizen.tokenNumber')}</th>
                    <th className="py-2 pr-3 font-semibold">Department / Service</th>
                    <th className="py-2 pr-3 font-semibold">{t('citizen.counter')}</th>
                    <th className="py-2 pr-3 font-semibold">Priority</th>
                    <th className="py-2 font-semibold">{t('citizen.estWait')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6EDF7]">
                  {queueSnapshot?.waiting.map((tok) => (
                    <tr key={tok.id} className="hover:bg-[#EBF2FC]/40">
                      <td className="py-2.5 pr-3 font-mono font-bold text-[#1A2639] whitespace-nowrap">
                        {tok.token_number}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-[#1A2639]">
                          {pickLocalized(tok as unknown as Record<string, unknown>, 'service_name')}
                        </div>
                        <div className="text-xs text-[#4A5B73]">
                          {pickLocalized(tok as unknown as Record<string, unknown>, 'dept_name')} &middot; {tok.slot_label}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#162B4D]">
                        Counter {tok.counter_number || 'TBD'}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded border ${
                            tok.priority_verified === 1
                              ? 'bg-[#E9F6F0] text-[#165941] border-[#C6E5D7]'
                              : 'bg-[#EFEFF9] text-[#3B3766] border-[#D5D4EC]'
                          }`}
                        >
                          {t(`priority.${tok.priority_category}`)}
                        </span>
                      </td>
                      <td className="py-2.5 font-mono text-[#4A5B73] whitespace-nowrap">
                        ~{tok.estimated_wait_min}m
                      </td>
                    </tr>
                  ))}
                  {(!queueSnapshot || queueSnapshot.waiting.length === 0) && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[#4A5B73] text-xs">
                        No citizens currently waiting in queue.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column: ESP32 SSD1306 OLED & Counter Status */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-[#101D30] border border-[#22395E] rounded-xl p-5 text-white space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-[#9FE3C8]" />
                <h2 className="font-display font-semibold text-sm text-[#FAFBFD]">
                  {t('queue.espMonitorTitle')}
                </h2>
              </div>
              <span className="text-[11px] font-mono text-[#9FE3C8]">SSD1306 128x64</span>
            </div>

            {/* Simulated OLED Screen */}
            <div className="bg-[#09111E] border-2 border-[#22395E] rounded-lg p-4 font-mono space-y-1.5">
              <div className="text-xs text-[#A9C9F5] tracking-widest">
                {latestOled?.line1 || 'CIVICQUEUE'}
              </div>
              <div className="text-xl font-bold text-[#9FE3C8] tracking-wide">
                {latestOled?.line2 || 'TOKEN: --'}
              </div>
              <div className="text-base font-semibold text-white">
                {latestOled?.line3 || 'COUNTER: --'}
              </div>
              <div className="text-xs text-[#F7DBA7] pt-1">
                {latestOled?.line4 || 'PLEASE WAIT'}
              </div>
            </div>

            {latestOled?.announcementText && (
              <div className="space-y-2">
                <div className="text-xs text-[#B5C6DC]">
                  Audio Prompt: &ldquo;{latestOled.announcementText}&rdquo;
                </div>
                <button
                  type="button"
                  onClick={() => speakAnnouncement(latestOled.announcementText!)}
                  className="w-full py-2 text-xs font-semibold bg-[#1E3557] hover:bg-[#27446E] border border-[#335484] rounded-md text-[#EBF2FC] transition-colors"
                >
                  {t('queue.testSpeech')}
                </button>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#D3DFEE] rounded-xl p-5 space-y-3">
            <h3 className="font-display font-bold text-base text-[#1A2639]">
              {t('queue.counterStatus')}
            </h3>
            <div className="space-y-2">
              {queueSnapshot?.counters.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#FAFBFD] border border-[#D3DFEE] text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#1A2639]">{c.label}</div>
                    <div className="text-[#4A5B73]">
                      {pickLocalized(c as unknown as Record<string, unknown>, 'dept_name')}
                    </div>
                  </div>
                  <span
                    className={`font-mono font-semibold px-2 py-0.5 rounded border ${
                      c.status === 'active'
                        ? 'bg-[#E9F6F0] text-[#165941] border-[#C6E5D7]'
                        : 'bg-[#FDF6E4] text-[#5C410A] border-[#EAD7A4]'
                    }`}
                  >
                    {t(`status.${c.status}`)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
