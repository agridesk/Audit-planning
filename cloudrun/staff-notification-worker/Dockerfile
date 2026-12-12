FROM node:22-alpine
WORKDIR /app
COPY transport-proof/actor-capabilities-v211.js /app/
COPY transport-proof/auditor-accept-direct-sheets-20.mjs /app/
COPY staff-notification-worker/company-management-readmodel-20.js /app/
COPY staff-notification-worker/company-scope-audit-destination-20.js /app/
COPY transport-proof/company-scope-hours-resolver-20.js /app/
COPY transport-proof/manager-approve-recipient-20.mjs /app/
COPY transport-proof/model-c-scope-allocation-20.mjs /app/
COPY transport-proof/notification-ecas-approval-firestore-20.js /app/
COPY transport-proof/notification-renderers/NotificationBuilder.js /app/notification-renderers/
COPY transport-proof/notification-renderers/NotificationRenderer_ApprovalOperational.js /app/notification-renderers/
COPY transport-proof/notification-renderers/NotificationRenderer_AuditorToManagerApproval.js /app/notification-renderers/
COPY transport-proof/notification-renderers/NotificationRenderer_LifecycleDigest.js /app/notification-renderers/
COPY transport-proof/notification-renderers/NotificationRenderer_ManagerToAuditorPlanning.js /app/notification-renderers/
COPY transport-proof/notification-renderers/NotificationRenderer_PlanningToClientDigest.js /app/notification-renderers/
COPY transport-proof/notification-renderers/NotificationRenderer_SharedHtmlHelpers.js /app/notification-renderers/
COPY transport-proof/notification-renderers/NotificationRenderer_WeeklyDigest.js /app/notification-renderers/
COPY transport-proof/notification-renderers/NotificationTestMail20.js /app/notification-renderers/
COPY staff-notification-worker/notification-template-preview-20.js /app/
COPY staff-notification-worker/package.json /app/
COPY staff-notification-worker/planning-atomic-firestore-store-20.js /app/
COPY transport-proof/planning-firestore-roster-20.js /app/
COPY transport-proof/planning-model-c-composition-commit-20.js /app/
COPY staff-notification-worker/planning-model-c-dev-resend-delivery-20.js /app/
COPY transport-proof/planning-model-c-extension-commit-20.js /app/
COPY transport-proof/planning-model-c-lifecycle-commit-20.js /app/
COPY transport-proof/planning-model-c-native-approve-20.js /app/
COPY staff-notification-worker/planning-model-c-native-cancel-20.js /app/
COPY staff-notification-worker/planning-model-c-native-event-dispatch-20.js /app/
COPY transport-proof/planning-model-c-native-plan-commit-20.js /app/
COPY transport-proof/planning-model-c-native-publication-20.js /app/
COPY staff-notification-worker/planning-model-c-native-reject-state-20.js /app/
COPY transport-proof/planning-model-c-standalone-visit-20.js /app/
COPY transport-proof/planning-native-readjust-20.js /app/
COPY staff-notification-worker/planning-native-swap-20.js /app/
COPY transport-proof/planning-ready-adjustment-20.js /app/
COPY staff-notification-worker/production-ecas-extension-mail.mjs /app/
COPY staff-notification-worker/production-staff-notification-policy.mjs /app/
COPY staff-notification-worker/reference-tables-firestore-20.js /app/
COPY transport-proof/rotation-ams-log-20.cjs /app/
COPY transport-proof/rotation-ams-strict-source-20.cjs /app/
COPY transport-proof/rotation-config-scope-slots-20.cjs /app/
COPY transport-proof/rotation-realized-audit-firestore-20.mjs /app/
COPY staff-notification-worker/scope-dependency-policy-20.mjs /app/
COPY transport-proof/sheet-import-audits-20.mjs /app/
COPY transport-proof/audit-business-identity-30.mjs /app/
COPY staff-notification-worker/worker.mjs /app/
RUN node --check worker.mjs && node -e "import('./planning-model-c-native-event-dispatch-20.js')"
USER node
ENTRYPOINT ["node","worker.mjs"]
