import { Router } from "express";
import { authenticate, requirePasswordChanged } from "../middleware/authenticate.middleware.js";
import { accountRouter } from "./account.routes.js";
import { adminRouter } from "./admin.routes.js";
import { allocationRouter } from "./allocation.routes.js";
import { authRouter } from "./auth.routes.js";
import { cacRouter } from "./cac.routes.js";
import { cdfRouter } from "./cdf.routes.js";
import { courseRouter } from "./course.routes.js";
import { folderRouter } from "./folder.routes.js";
import { healthRouter } from "./health.routes.js";
import { reportRouter } from "./report.routes.js";
import { userRouter } from "./user.routes.js";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);

apiRouter.use(authenticate, requirePasswordChanged);
apiRouter.use("/accounts", accountRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/cac", cacRouter);
apiRouter.use("/cac", cdfRouter);
apiRouter.use("/courses", courseRouter);
apiRouter.use("/reports", reportRouter);
apiRouter.use(allocationRouter);
apiRouter.use(folderRouter);
apiRouter.use(userRouter);
