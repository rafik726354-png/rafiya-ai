import React from 'react';
import { ArrowRight } from 'lucide-react';
import { AGENT_DEFINITIONS, UI_TEXT } from '../lib/i18n.ts';
import type { AgentId, Language } from '../types/agent.ts';

interface AgentsViewProps {
  language: Language;
  activeAgent: AgentId;
  onLaunchAgent: (agentId: AgentId, starterPrompt: string) => void;
}

export const AgentsView: React.FC<AgentsViewProps> = ({
  language,
  activeAgent,
  onLaunchAgent,
}) => {
  const t = UI_TEXT[language];

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {language === 'bn'
              ? 'মডুলার এআই এজেন্ট আর্কিটেকচার'
              : 'Modular Specialized Agent Architecture'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            {language === 'bn'
              ? 'প্রতিটি এজেন্ট মডিউল বাস্তব Gemini টুল, সার্চ গ্রাউন্ডিং, কোড অডিট, ফাইল পার্সিং বা Termux ব্রিজের সাথে যুক্ত।'
              : 'Every agent module connects directly to real Gemini reasoning, Search grounding, file parsing, or allowlisted Termux diagnostics.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {AGENT_DEFINITIONS.map((agent) => {
            const isSelected = agent.id === activeAgent;
            return (
              <div
                key={agent.id}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 bg-white dark:bg-slate-900 transition-colors ${
                  isSelected
                    ? 'border-teal-600 dark:border-teal-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'bn' ? agent.roleBn : agent.roleEn} ·{' '}
                    <span className="font-mono">{agent.tools.join(' / ')}</span>
                  </p>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {language === 'bn' ? agent.nameBn : agent.nameEn}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {language === 'bn' ? agent.descriptionBn : agent.descriptionEn}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchAgent(
                        agent.id,
                        language === 'bn' ? agent.samplePromptBn : agent.samplePromptEn
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap"
                  >
                    <span>{t.startWithAgent}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
