import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { createSession, SESSION_COOKIE } from "@/lib/auth";
import { isDemoMode } from "@/lib/demo-clock";
import { DEMO_ACCOUNTS } from "@/lib/constants";
import { AppError, handleApiError } from "@/lib/http";

const LoginSchema = z.union([
  z.object({
    demoEmail: z.string().email(),
  }),
  z.object({
    email: z.string().email("Enter a valid email address"),
    password: z.string().min(1, "Password is required"),
  }),
]);

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = LoginSchema.parse(body);

    let user;
    if ("demoEmail" in parsed) {
      if (!isDemoMode()) {
        throw new AppError(403, "DEMO_DISABLED", "Demo quick-login is disabled");
      }
      const allowedDemo = DEMO_ACCOUNTS.some(
        (a) => a.email.toLowerCase() === parsed.demoEmail.toLowerCase()
      );
      if (!allowedDemo) {
        throw new AppError(400, "INVALID_DEMO_ACCOUNT", "Invalid demo account");
      }
      user = await prisma.user.findUnique({
        where: { email: parsed.demoEmail.toLowerCase() },
        include: { department: true },
      });
      if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "Demo account not seeded");
      }
    } else {
      user = await prisma.user.findUnique({
        where: { email: parsed.email.trim().toLowerCase() },
        include: { department: true },
      });
      if (!user) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
      }
      const valid = await verifyPassword(parsed.password, user.passwordHash);
      if (!valid) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
      }
    }

    if (!user.isActive) {
      throw new AppError(
        403,
        "ACCOUNT_INACTIVE",
        "Your account has been deactivated. Contact HR."
      );
    }

    const { rawToken, expiresAt } = await createSession(user.id);

    const res = NextResponse.json({
      user: {
        id: user.id,
        employeeCode: user.employeeCode,
        name: user.name,
        email: user.email,
        role: user.role,
        jobTitle: user.jobTitle,
        departmentId: user.departmentId,
        departmentName: user.department?.name ?? null,
        isActive: user.isActive,
      },
    });

    res.cookies.set(SESSION_COOKIE, rawToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });

    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
