import 'dotenv/config';
import app from './app.js';
import { connectDB } from './config/db.js';

const PORT = Number(process.env.PORT) || 8000;
const HOST = process.env.HOST || '0.0.0.0';

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

async function start() {
  try {
    await connectDB();

    const server = app.listen(PORT, HOST, () => {
      const displayUrl = process.env.RENDER_EXTERNAL_URL
        ? process.env.RENDER_EXTERNAL_URL
        : `http://${HOST}:${PORT}`;
      console.log(`Server running on ${displayUrl}`);
    });

    server.on('error', (err) => {
      console.error('HTTP server error:', err);
      process.exit(1);
    });
  } catch (error) {
    console.error('Failed to start server:', error?.message || error);
    process.exit(1);
  }
}

start();