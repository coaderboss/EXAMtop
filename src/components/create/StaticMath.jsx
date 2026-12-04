// src/components/create/StaticMath.jsx
"use client";
import { memo, useMemo } from "react";
import { sanitizeMathHtml } from "../../lib/sanitizeHtml";

const StaticMath = memo(({ html, className }) => {
  const safeHtml = useMemo(() => sanitizeMathHtml(html), [html]);

  return (
    <div
      className={className}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
});

StaticMath.displayName = "StaticMath";

export default StaticMath;
