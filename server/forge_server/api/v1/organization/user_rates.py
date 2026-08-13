# Forge API - Organization Module - User Rates Router
# 用户费率 CRUD

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import UserRate
from forge_server.modules.organization.schemas import UserRateCreate, UserRateUpdate, UserRateResponse

# v4: 费率是薪资敏感数据, 读写都归财务 (旧版读端裸奔是泄漏点, 写端从 SETTINGS 总闸改归 FINANCIAL)
router = guarded_router("FLOW.FINANCIAL", label="财务中心")


@router.get("", response_model=List[UserRateResponse])
def get_user_rates(session: Session = Depends(get_session)):
    """获取所有用户费率"""
    return session.exec(select(UserRate)).all()


@router.post("", response_model=UserRateResponse)
def create_user_rate(rate: UserRateCreate, session: Session = Depends(get_session)):
    """创建单个用户费率"""
    db_rate = UserRate.model_validate(rate)
    session.add(db_rate)
    session.commit()
    session.refresh(db_rate)
    return db_rate


@router.post("/batch", response_model=List[UserRateResponse])
def create_user_rates_batch(rates: List[UserRateCreate], session: Session = Depends(get_session)):
    """批量创建用户费率"""
    db_rates = [UserRate.model_validate(r) for r in rates]
    session.add_all(db_rates)
    session.commit()
    for r in db_rates:
        session.refresh(r)
    return db_rates


@router.put("/{rate_id}", response_model=UserRateResponse)
def update_user_rate(rate_id: str, rate: UserRateUpdate, session: Session = Depends(get_session)):
    """更新用户费率"""
    db_rate = session.get(UserRate, rate_id)
    if not db_rate:
        raise HTTPException(status_code=404, detail="费率记录未找到")
    # 只更新非 None 的字段
    update_data = rate.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is not None:  # 过滤掉 None 值
            setattr(db_rate, key, value)
    session.add(db_rate)
    session.commit()
    session.refresh(db_rate)
    return db_rate


@router.delete("/{rate_id}")
def delete_user_rate(rate_id: str, session: Session = Depends(get_session)):
    """删除用户费率"""
    db_rate = session.get(UserRate, rate_id)
    if not db_rate:
        raise HTTPException(status_code=404, detail="费率记录未找到")
    session.delete(db_rate)
    session.commit()
    return {"message": "删除成功"}
