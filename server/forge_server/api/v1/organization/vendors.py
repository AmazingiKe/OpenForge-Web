# Forge API - Organization Module - Vendors Router
# 外包商管理 CRUD

from fastapi import Depends, HTTPException
from sqlmodel import Session, select
from typing import List

from forge_server.core.database import get_session
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.organization.models import Vendor
from forge_server.modules.organization.schemas import VendorCreate, VendorUpdate, VendorResponse

# v4 资源声明式: 外包数据价格敏感, GET 自动挂 VENDORS.VIEW, 写自动挂 VENDORS.EDIT
router = guarded_router("FLOW.VENDORS", label="外包面板")


@router.get("", response_model=List[VendorResponse])
def get_vendors(session: Session = Depends(get_session)):
    """获取所有外包商"""
    return session.exec(select(Vendor)).all()


@router.post(
    "",
    response_model=VendorResponse,)
def create_vendor(vendor: VendorCreate, session: Session = Depends(get_session)):
    """创建单个外包商"""
    db_vendor = Vendor.model_validate(vendor)
    session.add(db_vendor)
    session.commit()
    session.refresh(db_vendor)
    return db_vendor


@router.post(
    "/batch",
    response_model=List[VendorResponse],)
def create_vendors_batch(vendors: List[VendorCreate], session: Session = Depends(get_session)):
    """批量创建外包商"""
    db_vendors = [Vendor.model_validate(v) for v in vendors]
    session.add_all(db_vendors)
    session.commit()
    for v in db_vendors:
        session.refresh(v)
    return db_vendors


@router.put(
    "/{vendor_id}",
    response_model=VendorResponse,)
def update_vendor(vendor_id: str, vendor: VendorUpdate, session: Session = Depends(get_session)):
    """更新外包商"""
    db_vendor = session.get(Vendor, vendor_id)
    if not db_vendor:
        raise HTTPException(status_code=404, detail="外包商未找到")
    # 只更新非 None 的字段
    update_data = vendor.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if value is not None:  # 过滤掉 None 值
            setattr(db_vendor, key, value)
    session.add(db_vendor)
    session.commit()
    session.refresh(db_vendor)
    return db_vendor


@router.delete(
    "/{vendor_id}",)
def delete_vendor(vendor_id: str, session: Session = Depends(get_session)):
    """删除外包商"""
    db_vendor = session.get(Vendor, vendor_id)
    if not db_vendor:
        raise HTTPException(status_code=404, detail="外包商未找到")
    session.delete(db_vendor)
    session.commit()
    return {"message": "删除成功"}
