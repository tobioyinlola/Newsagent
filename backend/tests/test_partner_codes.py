"""Partner referral codes: the team makes one for a named person, signups through it are credited to that person, and the
team sees how it performs. Customers' own referral links keep working exactly as before."""

from decimal import Decimal

from sqlalchemy import func, select

from app.models import Checkout, DistributionRequest, PartnerSignup, Project, ReferralReward, User
from app.models.base import utcnow
from tests.conftest import OPS, OWNER
from tests.test_referrals import begin, link


async def make(client, **kw):
    r = await client.post("/v1/admin/referral-codes", headers=OPS, json={"person_name": "Ada Obi", **kw})
    assert r.status_code == 200, r.text
    return r.json()


async def sign_up(client, email, code):
    verify = await begin(client, email, code)
    assert (await client.post("/v1/auth/signup/verify", json=verify)).status_code == 200


async def test_a_code_is_made_for_a_person_and_signups_and_purchases_are_tracked(client, workspace, maker):
    made = await make(client, code="Ada-Obi", email="ada@partner.example")
    assert made["code"] == "ada-obi" and made["link"].endswith("/signup?ref=ada-obi") and made["signups"] == 0
    await sign_up(client, "first@example.com", "ADA-OBI")  # typed in any case
    await sign_up(client, "second@example.com", "ada-obi")
    async with maker() as db:
        wid = (await db.execute(select(User.workspace_id).where(User.email == "first@example.com"))).scalar_one()
        db.add(
            Checkout(
                workspace_id=wid, credits=Decimal("40"), amount_usd=Decimal("20"), provider="stripe", status="paid"
            )
        )
        db.add(
            Checkout(
                workspace_id=wid, credits=Decimal("5"), amount_usd=Decimal("2"), provider="stripe", status="pending"
            )
        )
        db.add(Project(workspace_id=wid, completed_at=utcnow()))  # a finished video
        db.add(Project(workspace_id=wid))  # a draft is not counted
        db.add(DistributionRequest(workspace_id=wid, created_by="first@example.com", submitted_at=utcnow()))
        db.add(DistributionRequest(workspace_id=wid, created_by="first@example.com"))  # not submitted: not counted
        await db.commit()
        assert (await db.execute(select(func.count(PartnerSignup.id)))).scalar_one() == 2
        assert (
            await db.execute(select(func.count(ReferralReward.id)))
        ).scalar_one() == 0  # a partner code is not a wallet reward
    listing = (await client.get("/v1/admin/referral-codes", headers=OPS)).json()
    row = listing["items"][0]
    assert (
        (row["signups"], row["buyers"]) == (2, 1)
        and Decimal(row["credits_bought"]) == 40
        and Decimal(row["revenue_usd"]) == 20
    )
    assert (row["videos"], row["distributions"]) == (1, 1)
    assert (
        listing["totals"]["signups"] == 2
        and listing["totals"]["videos"] == 1
        and listing["totals"]["distributions"] == 1
    )
    detail = (await client.get(f"/v1/admin/referral-codes/{made['id']}", headers=OPS)).json()
    assert len(detail["businesses"]) == 2 and detail["businesses"][0]["email"] in (
        "first@example.com",
        "second@example.com",
    )
    assert detail["person_name"] == "Ada Obi" and detail["email"] == "ada@partner.example"
    assert sorted((b["videos"], b["distributions"]) for b in detail["businesses"]) == [(0, 0), (1, 1)]


async def test_codes_are_unique_validated_pausable_and_kept_once_used(client, workspace, maker):
    a = await make(client, code="partner1")
    clash = await client.post("/v1/admin/referral-codes", headers=OPS, json={"person_name": "Bo", "code": "PARTNER1"})
    assert clash.status_code == 409
    bad = await client.post("/v1/admin/referral-codes", headers=OPS, json={"person_name": "Bo", "code": "no spaces!"})
    assert bad.status_code == 422
    own = (await link(client))["code"]  # a customer's own link code can't be reused as a partner code
    assert (
        await client.post("/v1/admin/referral-codes", headers=OPS, json={"person_name": "Bo", "code": own[:24]})
    ).status_code == 409
    auto = await make(client, person_name="Chidi Eze")
    assert auto["code"].startswith("chidieze")
    paused = await client.put(
        f"/v1/admin/referral-codes/{a['id']}", headers=OPS, json={"person_name": "Ada Obi", "status": "paused"}
    )
    assert paused.json()["status"] == "paused"
    await sign_up(client, "late@example.com", "partner1")  # paused: signup still works, nothing is credited
    async with maker() as db:
        assert (await db.execute(select(func.count(PartnerSignup.id)))).scalar_one() == 0
    await client.put(
        f"/v1/admin/referral-codes/{a['id']}", headers=OPS, json={"person_name": "Ada Obi", "status": "active"}
    )
    await sign_up(client, "on@example.com", "partner1")
    assert (await client.delete(f"/v1/admin/referral-codes/{a['id']}", headers=OPS)).status_code == 409  # has signups
    assert (await client.delete(f"/v1/admin/referral-codes/{auto['id']}", headers=OPS)).json() == {"ok": True}


async def test_customer_links_still_reward_and_only_the_team_can_manage_codes(client, workspace, maker):
    await make(client, code="partner2")
    mine = (await link(client))["code"]
    await sign_up(client, "cust@example.com", mine)
    async with maker() as db:
        assert (await db.execute(select(func.count(ReferralReward.id)))).scalar_one() == 1
        assert (await db.execute(select(func.count(PartnerSignup.id)))).scalar_one() == 0
    assert (await client.get("/v1/admin/referral-codes", headers=OWNER)).status_code in (401, 403)
