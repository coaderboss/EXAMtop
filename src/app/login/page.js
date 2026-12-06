// src/app/login/page.js
import { Suspense } from "react";
import AuthPortalExperience from "../../components/auth/AuthPortalExperience";

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[85vh] flex items-center justify-center bg-slate-50">
          <div className="w-10 h-10 border-[3px] border-[#185FA5] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <AuthPortalExperience />
    </Suspense>
  );
}
