import type { MessageKey, MessageParams } from "../i18n";

// 예상된 실패 (잘못된 입력, 단계 불일치, 권한 없음)
// 문장 대신 메시지 키를 담음. detail은 감싼 원래 오류 (예: 3행: …)
export class GameError extends Error {
  constructor(
    readonly code: MessageKey,
    readonly params: MessageParams = {},
    readonly status = 400,
    readonly detail?: GameError,
  ) {
    super(code);
  }
}
