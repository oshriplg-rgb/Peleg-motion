# PELEG Motion AI / Visual Director

עורך וידאו מבוסס AI לסרטוני דיבור בעברית — נבנה לפי `MOTION_AI_HANDOFF_1.md`,
בסדר העדיפויות של סעיף 12: **קודם מערכת כתוביות**, אחר כך **Edit Chat שבאמת
משנה את ה-State**, ורק אז השאר.

## הרצה

```bash
npm install

# פיתוח (שרת על 4600, קליינט על 5173 עם proxy):
npm run dev

# או בנפרד:
npm run dev:server
npm run dev:client

# פרודקשן: הקליינט הבנוי מוגש מהשרת עצמו
npm run build && npm start --workspace=server   # → http://localhost:4600
```

### משתני סביבה (אופציונליים)

| משתנה | תפקיד |
|---|---|
| `OPENAI_API_KEY` | תמלול אמיתי דרך Whisper (word-level timestamps). בלעדיו — מצב דמו מסומן במפורש. |
| `ANTHROPIC_API_KEY` | הבנת שפה חופשית בצ׳אט דרך Claude (פקודות שהמנתח החוקי לא זיהה). בלעדיו — מנתח חוקים בעברית בלבד. |
| `PORT` | פורט השרת (ברירת מחדל 4600). |

`ffmpeg` מותקן → ייצוא MP4 עם כתוביות צרובות; אחרת מיוצא קובץ `.ass` בלבד.
**ה-Preview בעורך לא תלוי ברנדר בכלל** — הוא מחושב חי מה-State בדפדפן.

## ארכיטקטורה

```
shared/   מודל הנתונים + הלוגיקה המשותפת
  types.ts     Project, Transcript, Events (subtitle/title/zoom/broll...)
  ops.ts       מנוע פעולות העריכה: resolveTargets → apply → verify → summary
  segment.ts   סגמנטציית כתוביות מודעת-עברית (הפסקות, פיסוק, מילות עזר)
  plan.ts      בניית תוכנית עריכה מהתמלול — החלטות מהתוכן, לא תבנית

server/   Express + אחסון JSON
  store.ts             Project State על הדיסק + Undo/Redo
  routes.ts            REST: פרויקטים, תמלול, עריכת תמלול, ops, chat, ייצוא
  transcribe/          ספקים: openai-whisper | mock (מסומן במפורש)
  chat/ruleParser.ts   פקודות עברית → EditOperation (דטרמיניסטי)
  chat/llm.ts          fallback ל-Claude עם structured outputs
  export/ass.ts        ASS + צריבת ffmpeg
  test/                45 טסטים, כולל רגרסיית "אין הצלחה מזויפת"

client/   React + Vite (RTL, פונטים עבריים ארוזים מקומית)
  screens/NewProject       מסך 1: העלאה, שפה, פורמט, רמת עריכה
  screens/TranscriptCheck  מסך 2: תיקון מילים, איחוד/פיצול, תזמון, מילים-לשורה
  screens/Editor           מסך 3: נגן גדול · ספרייה · Properties · טיימליין · Edit Chat
  components/Player        Overlay כתוביות חי: קריוקי, word-pop, הדגשות, גרירה, זום
```

## העיקרון המרכזי: אין הצלחה מזויפת

כל שינוי — מהצ׳אט, מ-Properties, מגרירה בנגן או מהטיימליין — עובר דרך
`applyOperation` ב-`shared/src/ops.ts`:

1. **הבנת הבקשה** → `EditOperation` מובנית (`update_style`, `move_by`, `set_emphasis`...)
2. **סיכום לפני יישום** — מה ישתנה, על כמה אלמנטים, באיזה טווח זמן, מקומי/גלובלי
3. **אישור המשתמש** (בצ׳אט)
4. **יישום** על עותק של ה-State
5. **אימות** — כל שדה שהובטח נבדק מול ה-State החדש; אם כלום לא השתנה בפועל
   (או שאין אלמנטים מתאימים) — נזרקת שגיאה, לא מוצגת הצלחה
6. **Undo/Redo** — כל מוטציה נרשמת בהיסטוריה

Scope לכל פקודה: `current` (הנבחר) · `time_range` · `similar` (לפי scopeTags) · `project`.

טסט הרגרסיה הקבוע (סעיף 19 במסמך): `server/test/ops.test.ts` →
`describe('הגנה מפני הצלחה מזויפת')`. רץ ב-`npm test`.

## מה מיושם ומה במפורש עוד לא

**מיושם (עדיפויות 1–2 + בסיס לעדיפות 4):**
- תמלול עם תזמוני מילים, מסך בדיקת תמלול מלא (עריכה, איחוד, פיצול, תזמון, מילים-לשורה)
- כתוביות כאובייקטים: בחירה, גרירה, סגנון, אנימציות כניסה/יציאה, הדגשות מילים, RTL, פונטים ארוזים
- Edit Chat עם Scope, סיכום, אישור, אימות, Undo/Redo — בעברית חופשית (חוקים + Claude)
- טיימליין רב-שכבתי, Properties, ספרייה (כותרת/זום), Preview מיידי ללא רנדר
- זומים מבוססי-תוכן ברמת עריכה דינמית (משפטי מפתח/מספרים, לא כל X שניות)
- ייצוא ASS/MP4

**לא מיושם עדיין — לפי הסדר במסמך:**
- עדיפות 3: Subject-aware composition (זיהוי אדם, mask, טקסט מאחורי דמות)
- עדיפות 5: מנוע B-roll סמנטי (הכפתור בספרייה מסומן "בקרוב" בכוונה)
- עדיפות 6: Style Profiles מסרטוני רפרנס
- Preview מקטע לפני רנדר מלא (הרנדר עצמו כבר מקטעי-בלתי-תלוי ב-Preview)
