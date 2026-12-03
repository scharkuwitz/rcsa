"""Mongolian messages the API shows to users. Codes and identifiers stay English."""

ERRORS = {
    400: "Оруулсан мэдээлэл буруу байна",
    401: "Нэвтрээгүй байна",
    403: "Хандах эрхгүй байна",
    404: "Олдсонгүй",
    409: "Энэ үйлдлийг одоогийн төлөвт хийх боломжгүй",
    413: "Оруулсан мэдээлэл буруу байна",
    500: "Алдаа гарлаа. Дахин оролдоно уу",
}

LOGIN_INVALID_CREDENTIALS = "И-мэйл эсвэл нууц үг буруу байна"
LOGIN_INVALID_INPUT = "И-мэйл болон нууц үгээ оруулна уу"
LOGIN_TOO_MANY = "Хэт олон удаа буруу оролдлоо. Хэсэг хүлээгээд дахин оролдоно уу"

INFO_LABELS = {
    "year": "Он",
    "title": "Нэр",
    "startDate": "Эхлэх огноо",
    "dueDate": "Дуусах огноо",
    "topMin": "ТОП эрсдэлийн доод тоо",
    "note": "Тэмдэглэл",
}


class cycle:  # noqa: N801 - a namespace of messages
    no_companies = "Дор хаяж нэг компани сонгоно уу"
    due_before_start = "Дуусах огноо эхлэх огнооноос өмнө байж болохгүй"
    empty_label = "Баганын нэр хоосон байна"
    unknown_company = "Олдоогүй эсвэл идэвхгүй компани сонгосон байна"
    duplicate_company = "Компани давхардсан байна"
    company_set_frozen = "Нийтлэгдсэн циклийн компанийн жагсаалтыг өөрчлөх боломжгүй"
    not_draft = "Зөвхөн ноорог төлөвтэй циклд хийх боломжтой"
    not_open = "Зөвхөн нээлттэй циклийг хаах боломжтой"
    closed = "Цикл хаагдсан тул засах боломжгүй"
    publish_failed = "Нийтлэх боломжгүй. Дараах асуудлыг засна уу:"
    stale_edit = (
        "Энэ хэсгийг өөр хэрэглэгч өөрчилсөн байна. Хуудсыг дахин ачаалж, өөрчлөлтөө дахин оруулна уу"
    )

    @staticmethod
    def duplicate_key(key: str) -> str:
        return f'"{key}" түлхүүртэй багана давхардсан байна'

    @staticmethod
    def select_no_options(label: str) -> str:
        return f'"{label}" сонголтот баганад сонголт оруулна уу'

    @staticmethod
    def duplicate_option(label: str) -> str:
        return f'"{label}" баганын сонголт давхардсан байна'

    @staticmethod
    def locked_changed(label: str) -> str:
        return f'"{label}" багана түгжээтэй тул идэвхгүй болгох эсвэл заавал биш болгох боломжгүй'

    @staticmethod
    def system_missing(label: str) -> str:
        return f'"{label}" системийн баганыг устгах боломжгүй'

    @staticmethod
    def system_changed(label: str) -> str:
        return f'"{label}" системийн баганын төрлийг өөрчлөх боломжгүй'

    @staticmethod
    def computed_required(label: str) -> str:
        return f'"{label}" тооцоолсон багана заавал байж болохгүй'

    @staticmethod
    def bad_custom_key(key: str) -> str:
        return f'"{key}" түлхүүр буруу байна (custom_ гэж эхэлж, латин жижиг үсэг, тоо, _ ашиглана)'

    @staticmethod
    def bad_custom_type(label: str) -> str:
        return f'"{label}" нэмэлт баганын төрөл буруу байна'

    @staticmethod
    def disabled_required(label: str) -> str:
        return f'"{label}" идэвхгүй багана заавал байж болохгүй'

    @staticmethod
    def field_frozen(field: str) -> str:
        return f'Нийтлэгдсэн циклийн "{field}" талбарыг өөрчлөх боломжгүй'


class register:  # noqa: N801
    sent = "Бүртгэлийг илгээсэн тул засах боломжгүй"
    closed = "Цикл хаагдсан тул засах боломжгүй"
    submit_failed = "Илгээх боломжгүй. Дараах асуудлыг засна уу:"
    no_items = "Дор хаяж нэг эрсдэл бүртгэнэ үү"
    stale = "Энэ эрсдэлийг өөр хэрэглэгч өөрчилсөн байна. Хуудсыг дахин ачаалж, өөрчлөлтөө дахин оруулна уу"
    bad_ref = "Сонгосон утга энэ циклийн лавлагаанд хамаарахгүй байна"
    plan_required = "M7–C25 эрсдэлд арга хэмжээ заавал"
    accept_not_allowed = "M7–C25 эрсдэлийг хүлээн зөвшөөрөх боломжгүй"

    @staticmethod
    def rule(seq: int, message: str) -> str:
        return f"№{seq}: {message}"

    @staticmethod
    def transition(a: str, b: str) -> str:
        return f'"{a}" төлөвөөс "{b}" төлөв рүү шилжих боломжгүй'

    @staticmethod
    def missing(seq: int, label: str) -> str:
        return f'№{seq}: "{label}" бөглөөгүй байна'

    @staticmethod
    def top_min(count: int, minimum: int) -> str:
        return f"ТОП эрсдэл дор хаяж {minimum} байх ёстой (одоо {count})"

    @staticmethod
    def unknown_column(key: str) -> str:
        return f'"{key}" нэмэлт багана энэ циклд алга'

    @staticmethod
    def bad_value(label: str) -> str:
        return f'"{label}" баганын утга буруу байна'

    @staticmethod
    def bad_option(label: str) -> str:
        return f'"{label}" баганад ийм сонголт алга'


class reference:  # noqa: N801
    save_failed = "Хадгалах боломжгүй. Дараах асуудлыг засна уу:"
    stale = "Лавлагааг өөр хэрэглэгч шинэчилсэн байна. Хуудсыг дахин ачаалж, өөрчлөлтөө дахин оруулна уу"
    no_types = "Дор хаяж нэг эрсдэлийн төрөл оруулна уу"
    empty_type = "Эрсдэлийн төрлийн нэр хоосон байна"
    duplicate_type = "Эрсдэлийн төрлийн нэр давхардсан"
    empty_scale = "Магадлал, нөлөөллийн нэр хоосон байна"
    empty_term = "Нэр томъёо хоосон байна"
    empty_response = "Арга хэмжээний төрлийн нэр хоосон байна"
    empty_grade = "Зэрэглэлийн нэр хоосон байна"
    empty_step = "Процессын алхам хоосон байна"
    bad_ranks = "Матрицын эрэмбийн оноо 1–25 хооронд, давхардалгүй байх ёстой"
    bad_structure = "Лавлагааны бүтэц буруу байна. Хуудсыг дахин ачаална уу"

    @staticmethod
    def used_type(label: str, count: int) -> str:
        return f'"{label}" төрөл {count} эрсдэлд ашиглагдсан тул устгах боломжгүй'
