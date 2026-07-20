import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { router } from './routes.js';
import { EXPORTS_DIR, UPLOADS_DIR } from './store.js';

const app = express();
const PORT = Number(process.env.PORT ?? 4600);

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use('/uploads', express.static(UPLOADS_DIR, { acceptRanges: true }));
app.use('/exports', express.static(EXPORTS_DIR));
app.use('/api', router);

// הגשת build של הקליינט בפרודקשן
const clientDist = path.resolve(import.meta.dirname, '../../client/dist');
app.use(express.static(clientDist));
app.get(/^\/(?!api|uploads|exports).*/, (_req, res) => {
  res.sendFile(path.join(clientDist, 'index.html'), (err) => {
    if (err) res.status(404).send('Client build not found. Run: npm run build --workspace=client');
  });
});

// שגיאות: OpError ודומיו מטופלים במסלולים; כאן רשת הביטחון
app.use((err: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(err.status ?? 500).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`PELEG Motion AI server → http://localhost:${PORT}`);
});
