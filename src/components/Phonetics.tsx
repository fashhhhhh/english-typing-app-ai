import { useEffect, useState } from 'react';
import type { AppSettings } from '../storage/types';

type Dictionary = Record<string, string>;
const loaders = {
  us: () => import('../data/phonetics-us.json'),
  uk: () => import('../data/phonetics-uk.json'),
};

function useAccent(accent: keyof typeof loaders, enabled: boolean) {
  const [data, setData] = useState<Dictionary>();
  useEffect(() => {
    if (!enabled || data) return;
    let active = true;
    loaders[accent]().then(module => {
      if (active) setData(module.default);
    }).catch(() => { /* 音标不可用时仍可正常跟打 */ });
    return () => { active = false; };
  }, [accent, enabled, data]);
  return enabled ? data : undefined;
}

export default function Phonetics({ word, accent }: { word: string; accent: AppSettings['phonetics'] }) {
  const key = word.toLowerCase();
  const us = useAccent('us', accent === 'us' || accent === 'both')?.[key];
  const uk = useAccent('uk', accent === 'uk' || accent === 'both')?.[key];
  if (!us && !uk) return null;
  return (
    <div data-testid="phonetics" className="flex flex-wrap justify-center gap-x-4 text-sm text-ui-muted sm:text-base">
      {typeof uk === 'string' && <span>英 <span lang="en-GB">{uk}</span></span>}
      {typeof us === 'string' && <span>美 <span lang="en-US">{us}</span></span>}
    </div>
  );
}
