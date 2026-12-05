// 화면 주소. app/page.tsx가 이 형식을 읽는다
//   /?room=CODE              참가자
//   /?room=CODE&host=1       진행자
//   /?room=CODE&screen=tv&key=TVKEY    TV (키가 맞아야 열림)
//   /?room=CODE&results=1    질문별 결과
export function roomPath(
  code: string,
  options: { asHost?: boolean; tv?: boolean; tvKey?: string | null; results?: boolean } = {},
) {
  const params = new URLSearchParams({ room: code });
  if (options.asHost) params.set("host", "1");
  if (options.tv) params.set("screen", "tv");
  if (options.tv && options.tvKey) params.set("key", options.tvKey);
  if (options.results) params.set("results", "1");
  return `/?${params}`;
}
