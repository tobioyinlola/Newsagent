"""The visitor's country, from the header the host puts on the request. Nothing else is read."""

from app.routes.geo import country_from


async def test_it_reads_the_country_header_and_never_guesses(client):
    assert (await client.get("/v1/public/geo", headers={"x-vercel-ip-country": "ng"})).json() == {"country": "NG"}
    assert (await client.get("/v1/public/geo", headers={"cf-ipcountry": "GB"})).json() == {"country": "GB"}
    assert (await client.get("/v1/public/geo")).json() == {"country": None}
    r = await client.get("/v1/public/geo", headers={"x-vercel-ip-country": "NG"})
    assert r.headers["cache-control"] == "private, no-store"


def test_a_header_that_is_not_a_country_is_ignored():
    for bad in ("", "XX", "T1", "NGA", "1", "N G", "<script>"):
        assert country_from({"x-vercel-ip-country": bad}) is None
    assert country_from({"x-vercel-ip-country": "XX", "cf-ipcountry": "KE"}) == "KE"  # the next header is tried
