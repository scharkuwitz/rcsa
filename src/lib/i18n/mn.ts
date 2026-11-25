// Mongolian UI strings. DB codes stay English; labels shown to users live here or in lookups.
export const mn = {
  appName: "RCSA",
  appSubtitle: "Эрсдэлийн үнэлгээ ба хяналтын өөрийн үнэлгээ",
  login: {
    title: "Нэвтрэх",
    email: "И-мэйл",
    password: "Нууц үг",
    submit: "Нэвтрэх",
    submitting: "Нэвтэрч байна...",
    invalidCredentials: "И-мэйл эсвэл нууц үг буруу байна",
    invalidInput: "И-мэйл болон нууц үгээ оруулна уу",
    tooManyAttempts: "Хэт олон удаа буруу оролдлоо. Хэсэг хүлээгээд дахин оролдоно уу",
    serverError: "Алдаа гарлаа. Дахин оролдоно уу",
  },
  nav: {
    auditorHome: "Аудиторын самбар",
    companyHome: "Компанийн самбар",
    logout: "Гарах",
    logoutFailed: "Гарч чадсангүй. Дахин оролдоно уу",
  },
  roles: {
    group_auditor: "Группын аудитор",
    risk_manager: "Эрсдэлийн менежер",
  },
  errors: {
    unauthorized: "Нэвтрээгүй байна",
    forbidden: "Хандах эрхгүй байна",
    notFound: "Олдсонгүй",
  },
} as const;
