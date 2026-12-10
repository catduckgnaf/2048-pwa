#!/usr/bin/env python3
"""Checks the Unraid Community Apps template for the conventions CA reviewers look for."""
import re
import sys
import xml.etree.ElementTree as ET

# Primary categories accepted by Community Applications.
CATEGORIES = {
    "AI", "Backup", "Cloud", "Crypto", "Downloaders", "Drivers", "GameServers",
    "HomeAutomation", "Other", "Productivity", "Security", "Tools", "MediaApp",
    "MediaServer", "Network",
}


def check(path):
    errors = []
    root = ET.parse(path).getroot()

    def text(tag):
        return (root.findtext(tag) or "").strip()

    for tag in ("Name", "Repository", "Network", "WebUI", "Support", "Project", "Overview", "Icon", "TemplateURL", "Category"):
        if not text(tag):
            errors.append(f"missing <{tag}>")

    if text("Repository") != "ghcr.io/catduckgnaf/2048-pwa:latest":
        errors.append(f"unexpected Repository {text('Repository')!r}")
    if text("Network") != "bridge":
        errors.append("Network must be bridge")
    for tag in ("Support", "Project", "Registry", "Icon", "TemplateURL"):
        if text(tag) and not text(tag).startswith("https://"):
            errors.append(f"<{tag}> must be an https URL")

    webui = text("WebUI")
    if re.search(r"\d+\.\d+\.\d+\.\d+", webui) or "localhost" in webui:
        errors.append("WebUI must not contain a literal address")
    match = re.fullmatch(r"http://\[IP\]:\[PORT:(\d+)\]/?", webui)
    if not match:
        errors.append("WebUI must look like http://[IP]:[PORT:<container port>]")

    ports = [c for c in root.findall("Config") if c.get("Type") == "Port"]
    if len(ports) != 1:
        errors.append(f"expected exactly one Port config, found {len(ports)}")
    else:
        port = ports[0]
        if port.get("Target") != "80":
            errors.append("container port (Target) must be 80")
        if port.get("Default") != "8080" or (port.text or "").strip() != "8080":
            errors.append("host port must default to 8080")
        if match and match.group(1) != port.get("Target"):
            errors.append("WebUI [PORT:n] must reference the container port")
    if len(root.findall("Config")) != 1:
        errors.append("this app needs no paths or variables; expected a single Config")

    for entry in text("Category").split():
        primary = entry.split(":")[0]
        if primary not in CATEGORIES:
            errors.append(f"unknown Category {entry!r}")

    if text("Privileged") not in ("", "false"):
        errors.append("must not be privileged")
    return errors


if __name__ == "__main__":
    bad = 0
    for path in sys.argv[1:]:
        for error in check(path):
            print(f"::error file={path}::{error}")
            bad += 1
    print("template OK" if not bad else f"{bad} problem(s)")
    sys.exit(1 if bad else 0)
