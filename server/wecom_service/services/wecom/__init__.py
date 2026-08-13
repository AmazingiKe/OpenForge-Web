"""
企业微信 API 调用的聚合导出模块。

对外只需要从 `services.wecom` 引入, 即可使用企业微信通讯录/审批等封装函数,
避免调用方感知内部模块拆分(`client` / `departments` / `approvals` 等)。
"""

from .approvals import (
    fetch_approval_detail,
    fetch_approval_list,
    fetch_approval_sp_no_list_all,
    fetch_approval_template_detail,
    fetch_corp_vacation_config,
    fetch_user_vacation_quota,
)
from .client import call_wecom_api
from .departments import (
    convert_userid_to_openid,
    fetch_department_detail,
    fetch_department_members,
    fetch_department_members_detail,
    fetch_department_simplelist,
    fetch_departments,
    fetch_user_detail,
    fetch_user_list_id,
)
