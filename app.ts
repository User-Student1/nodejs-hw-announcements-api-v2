import express from "express";
import type { NextFunction, Request, Response } from "express";
import swaggerUi from "swagger-ui-express";
import cookieParser from "cookie-parser";
import "dotenv/config";
import helmet from "helmet";
import cors from "cors";
import createHttpError from "http-errors";
import { pinoHttp } from "pino-http";
import logger from "./src/logger.ts";

import { generateOpenApiDocument } from "./src/openapi.ts";
import authRoutes from "./src/routes/auth.routes.ts";
import announcementsRoutes from "./src/routes/announcements.routes.ts";

const app = express();

// Log every HTTP request
app.use(
  pinoHttp({
    logger,
    // Keep request logs short: method, url, status
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, url: req.url }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
    // 2xx/3xx -> info, 4xx -> warn, 5xx -> error
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
  }),
);

// Security headers for every response
app.use(helmet());

// CORS: only origins listed in ALLOWED_ORIGINS
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Requests without Origin (REST Client, curl, server-to-server) are allowed
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      callback(createHttpError(403, "Not allowed by CORS"));
    },
  }),
);

app.use(express.json());
app.use(cookieParser());
const openApiDocument = generateOpenApiDocument();
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiDocument));

app.use("/auth", authRoutes);
app.use("/announcements", announcementsRoutes);

// 404 Not Found handler - must be after all routes
app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Not found" });
});

// Error handling middleware
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  // Client errors (4xx) are warnings, server errors (5xx) are real errors
  if (err.status && err.status < 500) {
    logger.warn({ status: err.status, message: err.message }, "Client error");
  } else {
    logger.error({ err }, "Server error");
  }

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      error: "Validation failed",
      details: {
        body: ["Invalid JSON format in request body"],
      },
    });
  }

  if (err.status && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: err.message });
  }

  if (err.code === "P2025") {
    return res.status(404).json({ error: "Resource not found" });
  }

  if (err.code === "P2002") {
    return res.status(409).json({ error: "Unique constraint violation" });
  }

  if (err.code === "P2003") {
    return res.status(400).json({ error: "Foreign key constraint failed" });
  }

  res.status(500).json({ error: "Internal server error" });
});

const PORT = process.env.PORT || 3000;

// Start the server (skipped in tests: they use the exported app directly)
if (process.env.NODE_ENV !== "test") {
  app.listen(PORT, (error) => {
    if (error) {
      logger.error({ err: error }, "Server failed to start");
      process.exit(1);
    }
    logger.info(`Server is running on port ${PORT}: http://localhost:${PORT}/api-docs`);
  });
}

export default app;