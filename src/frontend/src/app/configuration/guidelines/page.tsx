"use client";

import React from "react";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { AppShell } from "@/components/layout/AppShell";
import { ModelsGuidelinesCard } from "@/components/configuration/ModelsGuidelinesCard";
import { GuidelineTaxonomyConfig } from "@/components/guidelines/GuidelineTaxonomyConfig";
import { GuidelineRuleLookup } from "@/components/guidelines/GuidelineRuleLookup";
import { canAccessGuidelines } from "@/lib/auth/roles";
import { useT } from "@/lib/i18n";

export default function GuidelinesPage() {
  const t = useT();
  return <AuthGuard permissionCheck={canAccessGuidelines}
    requiredPermissionName={t("configuration.permission.guidelines")}>
    <AppShell activeKey="configuration">
      <div className="lx-page lx-guideline-page">
        <div className="lx-head"><div className="lx-head__text">
          <h1 className="lx-h1">{t("configuration.guidelines.title")}</h1>
          <p className="lx-lead">{t("configuration.guidelines.lead")}</p>
        </div></div>
        <ModelsGuidelinesCard guidelineExtra={<><GuidelineTaxonomyConfig /><GuidelineRuleLookup /></>} />
      </div>
    </AppShell>
  </AuthGuard>;
}
