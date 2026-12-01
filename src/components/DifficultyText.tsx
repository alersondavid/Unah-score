import { Feather, Flame, Minus } from 'lucide-react';
import type { DifficultyLevel } from '../types/academic';

interface DifficultyTextProps {
  difficulty: DifficultyLevel;
  score?: number;
  showIcon?: boolean;
}

export function DifficultyText({
  difficulty,
  score,
  showIcon = true,
}: DifficultyTextProps) {
  if (difficulty === 'facil') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        {showIcon && <Feather className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
        <span>Fácil</span>
        {typeof score === 'number' && (
          <span className="font-mono tabular-nums text-emerald-600 font-normal">
            {score}/10
          </span>
        )}
      </span>
    );
  }

  if (difficulty === 'dificil') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 whitespace-nowrap">
        {showIcon && <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
        <span>Difícil</span>
        {typeof score === 'number' && (
          <span className="font-mono tabular-nums text-rose-600 font-normal">
            {score}/10
          </span>
        )}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
      {showIcon && <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>Media</span>
      {typeof score === 'number' && (
        <span className="font-mono tabular-nums text-amber-600 font-normal">
          {score}/10
        </span>
      )}
    </span>
  );
}
