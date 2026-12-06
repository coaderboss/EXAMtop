// src/app/page.js
"use client";
import { useState, useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { MotionConfig, motion } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import LandingNavbar from "../components/landing/LandingNavbar";
import HeroSection from "../components/landing/HeroSection";
import AntiCheatAndBentoSection from "../components/landing/AntiCheatAndBentoSection";
import TerminalSandboxSection from "../components/landing/TerminalSandboxSection";
import SideBySideRolesAndPortals from "../components/landing/SideBySideRolesAndPortals";

const emptySubscribe = () => () => {};

export default function HomePage() {
  const router = useRouter();
  const { currentUser, userRole } = useAuth();

  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const [showOfflineModal, setShowOfflineModal] = useState(false);

  // Post-Auth Redirect Engine
  useEffect(() => {
    if (currentUser && userRole) {
      if (currentUser.profileLocked === false && userRole !== "admin") {
        router.replace("/onboarding");
      } else if (userRole === "admin") {
        router.replace("/admin");
      } else if (userRole === "student" || userRole === "guest") {
        router.replace("/student-dashboard");
      } else if (userRole === "examiner") {
        router.replace("/dashboard");
      }
    }
  }, [currentUser, userRole, router]);

  if (!isMounted || currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 0.9, ease: "linear" }}
          className="w-11 h-11 border-[3px] border-[#185FA5] border-t-transparent rounded-full shadow-md"
        />
      </div>
    );
  }

  const navigateToAuth = (role) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("isOfflineMode", "false");
    }
    router.push(`/login?role=${role}`);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-white text-slate-800 font-sans overflow-x-clip selection:bg-[#185FA5] selection:text-white">
        <LandingNavbar onOpenOffline={() => setShowOfflineModal(true)} />

        <main>
          <HeroSection onOpenOffline={() => setShowOfflineModal(true)} />
          <AntiCheatAndBentoSection />
          <TerminalSandboxSection />
          <SideBySideRolesAndPortals
            onOpenExaminer={() => navigateToAuth("examiner")}
            onOpenStudent={() => navigateToAuth("student")}
            onOpenOffline={() => setShowOfflineModal(true)}
            showOfflineModal={showOfflineModal}
            onCloseOffline={() => setShowOfflineModal(false)}
            onSelectOfflineRoute={(route) => {
              if (typeof window !== "undefined") {
                localStorage.setItem("isOfflineMode", "true");
              }
              setShowOfflineModal(false);
              router.push(route);
            }}
          />
        </main>
      </div>
    </MotionConfig>
  );
}
