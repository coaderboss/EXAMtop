// src/components/SmilesViewer.js
"use client";
import { useEffect, useRef, useState } from "react";

const SMILES_SCRIPT_ID = "examitop-smiles-drawer-sdk";
const SMILES_PRIMARY_CDN =
  "https://cdn.jsdelivr.net/npm/smiles-drawer@1.0.10/dist/smiles-drawer.min.js";
const SMILES_FALLBACK_CDN =
  "https://unpkg.com/smiles-drawer@1.0.10/dist/smiles-drawer.min.js";

function loadSmilesDrawerOnce() {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.SmilesDrawer) return Promise.resolve(true);
  if (window.__examitopSmilesLoadPromise) {
    return window.__examitopSmilesLoadPromise;
  }

  window.__examitopSmilesLoadPromise = new Promise((resolve) => {
    const existing = document.getElementById(SMILES_SCRIPT_ID);
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.SmilesDrawer)), {
        once: true,
      });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = SMILES_SCRIPT_ID;
    script.src = SMILES_PRIMARY_CDN;
    script.crossOrigin = "anonymous";
    script.async = true;
    script.onload = () => resolve(Boolean(window.SmilesDrawer));
    script.onerror = () => {
      const fallback = document.createElement("script");
      fallback.src = SMILES_FALLBACK_CDN;
      fallback.crossOrigin = "anonymous";
      fallback.async = true;
      fallback.onload = () => resolve(Boolean(window.SmilesDrawer));
      fallback.onerror = () => resolve(false);
      document.body.appendChild(fallback);
    };
    document.body.appendChild(script);
  });

  return window.__examitopSmilesLoadPromise;
}

export default function SmilesViewer({ smilesCode, width = 300, height = 300 }) {
  const canvasRef = useRef(null);
  const [isLoaded, setIsLoaded] = useState(
    () => typeof window !== "undefined" && Boolean(window.SmilesDrawer),
  );

  // Single-flight cross-origin SDK loader (avoids sync setState in effect)
  useEffect(() => {
    if (isLoaded) return undefined;
    let active = true;
    loadSmilesDrawerOnce().then((ok) => {
      if (active && ok) setIsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [isLoaded]);

  // Draw the molecule once SDK is loaded and SMILES string changes
  useEffect(() => {
    if (!isLoaded || !smilesCode || !canvasRef.current || !window.SmilesDrawer) {
      return;
    }

    try {
      const options = {
        width,
        height,
        bondThickness: 1.5,
        compactDrawing: false,
      };
      const smilesDrawer = new window.SmilesDrawer.Drawer(options);

      window.SmilesDrawer.parse(
        smilesCode,
        (tree) => {
          if (canvasRef.current) {
            smilesDrawer.draw(tree, canvasRef.current, "light", false);
          }
        },
        () => {
          // Silent ignore while user types incomplete SMILES syntax
        },
      );
    } catch (e) {
      console.error("Smiles Engine Error:", e);
    }
  }, [smilesCode, width, height, isLoaded]);

  return (
    <div className="flex justify-center bg-white rounded-lg p-2.5 border border-slate-300 max-w-full overflow-x-auto">
      <canvas ref={canvasRef} className="max-w-full h-auto" />
    </div>
  );
}
