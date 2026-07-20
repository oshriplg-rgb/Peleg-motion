/**
 * ייצוא כתוביות לפורמט ASS (עם הדגשת מילים בסגנון קריוקי) וצריבה ל-MP4
 * באמצעות ffmpeg כשהוא זמין. ה-Preview בעורך הוא בזמן אמת (Overlay בדפדפן) —
 * הרנדר כאן נדרש רק לקובץ סופי, ואף שינוי בעריכה לא מחייב אותו.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import type { Project, SubtitleEvent } from '@motion/shared';
import { splitToLines } from '@motion/shared';

const PLAY_RES = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350] } as const;

function assColor(hex: string, alpha = '00'): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  const r = full.slice(0, 2);
  const g = full.slice(2, 4);
  const b = full.slice(4, 6);
  return `&H${alpha}${b}${g}${r}`.toUpperCase();
}

function assTime(t: number): string {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  const cs = Math.floor((t % 1) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function buildAss(project: Project): string {
  const [resX, resY] = PLAY_RES[project.format] ?? PLAY_RES['9:16'];
  const subs = project.events.filter((e): e is SubtitleEvent => e.type === 'subtitle');

  const header = `[Script Info]
Title: ${project.name}
ScriptType: v4.00+
PlayResX: ${resX}
PlayResY: ${resY}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Heebo,64,&H00FFFFFF,&H004DD8FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,5,20,20,20,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Text
`;

  const lines = subs
    .sort((a, b) => a.startTime - b.startTime)
    .map((sub) => {
      const x = Math.round((sub.position.x / 100) * resX);
      const y = Math.round((sub.position.y / 100) * resY);
      const displayLines = splitToLines(
        sub.words,
        Math.ceil(sub.words.length / Math.max(1, sub.maxLines)),
        sub.maxLines,
      );

      let wordIdx = 0;
      const renderedLines = displayLines.map((line) =>
        line
          .map(() => {
            const w = sub.words[wordIdx++];
            const durCs = Math.max(1, Math.round((w.end - w.start) * 100));
            const emphasisTag = w.emphasis
              ? `{\\c${assColor(sub.style.highlightColor)}\\b1}`
              : '';
            const resetTag = w.emphasis ? `{\\c${assColor(sub.style.color)}\\b${sub.style.bold ? 1 : 0}}` : '';
            return `{\\k${durCs}}${emphasisTag}${w.text}${resetTag}`;
          })
          .join(' '),
      );

      const style =
        `{\\pos(${x},${y})` +
        `\\fs${sub.style.fontSize}` +
        `\\c${assColor(sub.style.color)}` +
        `\\2c${assColor(sub.style.highlightColor)}` +
        (sub.style.strokeColor ? `\\3c${assColor(sub.style.strokeColor)}\\bord${sub.style.strokeWidth ?? 3}` : '') +
        (sub.animation.in === 'fade' || sub.animation.in === 'word-pop'
          ? `\\fad(${Math.round(sub.animation.duration * 1000)},${Math.round(sub.animation.duration * 1000)})`
          : '') +
        `}`;

      const text = style + renderedLines.join('\\N');
      return `Dialogue: 0,${assTime(sub.startTime)},${assTime(sub.endTime)},Default,,0,0,0,,${text}`;
    });

  return header + lines.join('\n') + '\n';
}

export function ffmpegAvailable(): boolean {
  return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
}

export function burnSubtitles(
  videoPath: string,
  assPath: string,
  outPath: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const escaped = assPath.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
    const proc = spawn('ffmpeg', [
      '-y', '-i', videoPath,
      '-vf', `ass=${escaped}`,
      '-c:a', 'copy',
      outPath,
    ]);
    let stderr = '';
    proc.stderr.on('data', (d) => (stderr += d.toString()));
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outPath)) resolve();
      else reject(new Error(`ffmpeg נכשל (${code}): ${stderr.slice(-500)}`));
    });
    proc.on('error', reject);
  });
}

export function exportPaths(exportsDir: string, projectId: string) {
  return {
    ass: path.join(exportsDir, `${projectId}.ass`),
    mp4: path.join(exportsDir, `${projectId}.export.mp4`),
  };
}
