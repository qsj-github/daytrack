"""支付状态路由 - 返回用户当前付费状态。

注意：当前阶段为 MVP，支付系统暂未接入，此接口仅返回用户数据库中的付费状态。
未来接入支付网关时，需在此处添加：
- 支付订单创建接口
- 支付回调处理（需验证签名）
- 订阅状态同步
"""
from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from auth import get_current_user, _is_paid_active
from models import User, get_db

router = APIRouter(prefix="/api/payment", tags=["payment"])


@router.get("/status")
def get_payment_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """获取当前用户的付费状态。"""
    # 刷新用户状态（db 可能有更新）
    db.refresh(current_user)
    is_paid = _is_paid_active(current_user)

    return {
        "is_paid": is_paid,
        "paid_until": current_user.paid_until.isoformat() if current_user.paid_until else None,
        "plan": "pro" if is_paid else "free",
        "limits": {
            "free": {
                "llm_per_minute": 5,
                "llm_per_day": 30,
                "scoring_per_minute": 3,
                "scoring_per_day": 10,
            },
            "paid": {
                "llm_per_minute": 20,
                "llm_per_day": 200,
                "scoring_per_minute": 3,
                "scoring_per_day": 50,
            },
        },
    }
