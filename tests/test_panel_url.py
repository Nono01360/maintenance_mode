"""0.11.4 — le panneau vit à /maintenance-mode ; « /maintenance » appartient à Home Assistant et n'est jamais touché."""
from types import SimpleNamespace

from custom_components.maintenance_mode.const import (
    LEGACY_PANEL_URL_PATH,
    PANEL_URL_PATH,
)

from .test_maintenance import _setup


async def test_panel_registered_on_its_own_address(hass):
    await _setup(hass)
    panels = hass.data["frontend_panels"]
    assert PANEL_URL_PATH == "maintenance-mode" and LEGACY_PANEL_URL_PATH == "maintenance"
    assert PANEL_URL_PATH in panels and LEGACY_PANEL_URL_PATH not in panels
    assert panels[PANEL_URL_PATH].sidebar_title == "Maintenance"


async def test_home_assistant_own_maintenance_panel_is_never_touched(hass):
    entry, _ = await _setup(hass)
    sentinel = SimpleNamespace(name="panneau de Home Assistant")
    hass.data["frontend_panels"][LEGACY_PANEL_URL_PATH] = sentinel
    assert await hass.config_entries.async_reload(entry.entry_id)          # retire puis remet NOTRE panneau
    await hass.async_block_till_done()
    assert hass.data["frontend_panels"][LEGACY_PANEL_URL_PATH] is sentinel
    assert PANEL_URL_PATH in hass.data["frontend_panels"]
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert PANEL_URL_PATH not in hass.data["frontend_panels"] and hass.data["frontend_panels"][LEGACY_PANEL_URL_PATH] is sentinel
    assert await hass.config_entries.async_remove(entry.entry_id)
    assert hass.data["frontend_panels"][LEGACY_PANEL_URL_PATH] is sentinel
