from user_gate.server import _validate_confirmation_question


def test_confirmation_question_rejects_numbered_choice() -> None:
    error = _validate_confirmation_question(
        "请选择：(1) 保持现状；(2) 增加 3D 动效。",
    )

    assert error is not None
    assert "yes/no" in error


def test_confirmation_question_accepts_one_concrete_yes_no_action() -> None:
    assert _validate_confirmation_question(
        "是否批准保持当前 BeanCard 动效并继续交付？",
    ) is None
