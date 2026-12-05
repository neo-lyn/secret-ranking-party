import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(["dist/**", ".next/**", ".vinext/**", ".wrangler/**", "next-env.d.ts"]),
  {
    rules: {
      // 한 페이지 앱이라 쿼리(?room=…)만 바뀌어도 상태를 처음부터 다시 읽도록 일부러 전체 이동을 씁니다.
      "@next/next/no-html-link-for-pages": "off",
    },
  },
]);
