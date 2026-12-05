import type { Question } from "../party/types";
import type { Locale } from ".";

type SuggestedQuestion = Pick<Question, "title" | "type" | "options">;

const people = (title: string): SuggestedQuestion => ({ title, type: "people", options: [] });
const choice = (title: string, options: string[]): SuggestedQuestion => ({
  title,
  type: "choice",
  options,
});

type Content = {
  suggestedQuestions: SuggestedQuestion[];
  // 체험·첫 화면용 가상 인물. 마지막이 체험 모드의 '나'
  samplePeople: string[];
  demo: {
    partyName: string;
    questions: SuggestedQuestion[];
    // 가상 참가자의 고른 이유 (samplePeople 순서)
    reasons: string[];
    // 이유 필수인 객관식 질문에 쓰는 가상 이유
    anyReason: string;
  };
  landingPreview: { question: string; ranking: { name: string; votes: number }[]; quiz: string };
};

export const content: Record<Locale, Content> = {
  ko: {
    suggestedQuestions: [
      people("AI에게 뇌 외주를 가장 많이 할 것 같은 사람은?"),
      people("갑자기 연예인이 된다면 가장 빨리 논란에 휘말릴 사람은?"),
      people("말년에 가장 부자가 되어 있을 사람은?"),
      people("친구가 힘들 때 제일 먼저 달려와 줄 것 같은 사람은?"),
      people("제일 장수할 것 같은 사람은?"),
      people("아이돌 서바이벌에 나가면 데뷔조가 되었을 것 같은 사람은?"),
      people("분위기 메이커이자 없으면 허전할 사람은?"),
      people("상견례 프리패스상일 것 같은 사람은?"),
      people("연애 프로그램에 나가면 제일 화제의 인물이 될 것 같은 사람은?"),
      people("좀비 사태가 나면 가장 오래 살아남을 것 같은 사람은?"),
      people("무인도에 딱 한 명만 데려간다면 함께할 사람은?"),
      people("10년 뒤 가장 의외의 직업을 갖고 있을 것 같은 사람은?"),
      people("갑자기 연락을 끊고 세계 여행을 떠날 것 같은 사람은?"),
      people("노래방에서 마이크를 끝까지 놓지 않을 사람은?"),
      people("로또 1등에 당첨되면 끝까지 비밀로 할 것 같은 사람은?"),
      people("첫인상과 지금이 가장 다른 사람은?"),
      people("길을 잃었을 때 믿고 따라갈 사람은?"),
      people("고민 상담을 가장 잘해 줄 것 같은 사람은?"),
      people("예능에 나가면 바로 뜰 것 같은 사람은?"),
      people("단체 사진에서 늘 눈을 감고 있을 것 같은 사람은?"),
      people("가장 먼저 결혼할 것 같은 사람은?"),
      choice("다음 중 평생 하나만 먹는다면 고를 음식은?", ["치킨", "피자", "떡볶이", "라면"]),
      choice("다음 중 내 여행 스타일에 가장 가까운 것은?", [
        "철저한 계획파",
        "완전 즉흥파",
        "따라가는 파",
      ]),
      choice("다음 중 가장 갖고 싶은 초능력은?", [
        "순간이동",
        "투명인간",
        "마음 읽기",
        "시간 멈추기",
      ]),
      choice("다음 중 가장 마음에 드는 휴일 계획은?", [
        "집에서 뒹굴기",
        "맛집 탐방",
        "운동",
        "당일치기 여행",
      ]),
      choice("다음 중 중국집에서 주문할 메뉴는?", ["짜장면", "짬뽕", "볶음밥", "탕수육만"]),
      choice("다음 중 우리 모임을 가장 잘 표현하는 말은?", [
        "가족",
        "먹방",
        "아무말 대잔치",
        "추억",
      ]),
      choice("다음 중 요즘 가장 빠져 있는 것은?", ["운동", "게임", "드라마·예능", "맛집 탐방"]),
      choice("다음 중 올해 돈을 쓰고 가장 만족한 것은?", [
        "여행",
        "전자기기",
        "맛있는 음식",
        "취미 용품",
      ]),
    ],
    samplePeople: ["지우", "서연", "민준", "하은", "도윤", "수아", "예준"],
    demo: {
      partyName: "체험용 파티",
      questions: [
        people("좀비 사태가 나면 가장 오래 살아남을 것 같은 사람은?"),
        choice("다음 중 평생 하나만 먹는다면 고를 음식은?", ["치킨", "피자", "떡볶이", "라면"]),
        choice("다음 중 우리 모임을 가장 잘 표현하는 말은?", [
          "가족",
          "먹방",
          "아무말 대잔치",
          "추억",
        ]),
      ],
      reasons: [
        "평소에도 집 밖으로 안 나가서 이미 생존 모드",
        "쉬는 날에 등산을 가는 체력",
        "냉장고에 비상식량이 항상 꽉 차 있음",
        "겁이 많아서 위험한 곳엔 절대 안 감",
        "길치라서 좀비도 못 찾아올 듯",
        "눈치가 빨라서 제일 먼저 도망감",
        "운이 좋다. 뽑기는 늘 1등",
      ],
      anyReason: "그냥 이게 제일 끌렸어요",
    },
    landingPreview: {
      question: "무인도에 딱 한 명만 데려간다면?",
      ranking: [
        { name: "민준", votes: 3 },
        { name: "서연", votes: 2 },
        { name: "하은", votes: 1 },
      ],
      quiz: "퀴즈 · 2등은 누구?",
    },
  },

  en: {
    suggestedQuestions: [
      people("Who would outsource the most thinking to AI?"),
      people("If they became celebrities overnight, who would get caught up in a scandal first?"),
      people("Who will be the richest later in life?"),
      people("Who would be the first to show up when a friend is having a hard time?"),
      people("Who is most likely to live the longest?"),
      people("Who would make the debut lineup on an idol competition show?"),
      people("Who is the life of the party and would be missed the most if they weren't there?"),
      people("Who would win over their future in-laws at the first meeting?"),
      people("Who would get people talking the most on a dating show?"),
      people("Who would survive a zombie apocalypse the longest?"),
      people("If you could take only one person to a desert island, who would it be?"),
      people("Who will have the most surprising job in ten years?"),
      people("Who is most likely to go off the grid and travel the world?"),
      people("Who would never let go of the mic at karaoke?"),
      people("Who would keep a lottery win secret forever?"),
      people("Whose first impression was furthest from who they really are?"),
      people("If you were lost, who would you follow?"),
      people("Who gives the best advice?"),
      people("Who would go viral on a reality show?"),
      people("Who always has their eyes closed in group photos?"),
      people("Who is most likely to get married first?"),
      choice("Which food would you choose if you could only eat one forever?", [
        "Pizza",
        "Burgers",
        "Tacos",
        "Ramen",
      ]),
      choice("Which option best describes your travel style?", [
        "Plan everything",
        "Totally spontaneous",
        "Just tag along",
      ]),
      choice("Which superpower would you choose?", [
        "Teleportation",
        "Invisibility",
        "Mind reading",
        "Stopping time",
      ]),
      choice("Which plan sounds like the perfect day off?", [
        "Staying in",
        "Food tour",
        "Working out",
        "Day trip",
      ]),
      choice("Which pizza topping would you pick?", [
        "Pepperoni",
        "Pineapple",
        "Mushrooms",
        "Just cheese",
      ]),
      choice("Which word best describes our group?", ["Family", "Foodies", "Chaos", "Memories"]),
      choice("Which of these have you been most into lately?", [
        "Working out",
        "Games",
        "TV shows",
        "Food spots",
      ]),
      choice("Which of these was most worth spending money on this year?", [
        "A trip",
        "Gadgets",
        "Great food",
        "Hobby gear",
      ]),
    ],
    samplePeople: ["Alice", "Mary", "Asher", "Olive", "Alex", "Kai", "Aria"],
    demo: {
      partyName: "Demo party",
      questions: [
        people("Who would survive a zombie apocalypse the longest?"),
        choice("Which food would you choose if you could only eat one forever?", [
          "Pizza",
          "Burgers",
          "Tacos",
          "Ramen",
        ]),
        choice("Which word best describes our group?", ["Family", "Foodies", "Chaos", "Memories"]),
      ],
      reasons: [
        "Never leaves the house anyway. Already in survival mode.",
        "Goes hiking on days off. The stamina is unreal.",
        "The fridge is always stocked like a bunker.",
        "Too scared to go anywhere dangerous.",
        "Gets lost so often the zombies would never find them.",
        "Always the first to sense trouble and leave.",
        "Ridiculously lucky. Wins every raffle.",
      ],
      anyReason: "It just felt right",
    },
    landingPreview: {
      question: "Who would you take to a desert island?",
      ranking: [
        { name: "Asher", votes: 3 },
        { name: "Mary", votes: 2 },
        { name: "Olive", votes: 1 },
      ],
      quiz: "Quiz · Who came 2nd?",
    },
  },
};
