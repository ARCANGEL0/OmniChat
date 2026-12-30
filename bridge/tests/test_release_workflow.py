from __future__ import annotations

import re
import unittest
from pathlib import Path

WORKFLOW = (Path(__file__).resolve().parents[2] / ".github" / "workflows" / "bridge-release.yml").read_text()


class ReleaseWorkflowTests(unittest.TestCase):
    """The tests run third-party code; only the job that publishes may write or sign anything."""

    def test_read_only_by_default(self):
        top = WORKFLOW.split("\njobs:")[0]
        self.assertRegex(top, r"permissions:\n  contents: read\n")
        self.assertNotIn("write", top)

    def test_only_the_release_job_can_write_or_attest(self):
        test_job, release_job = WORKFLOW.split("\n  release:")
        self.assertNotIn("write", test_job.split("\njobs:")[1])
        for permission in ("contents: write", "id-token: write", "attestations: write"):
            self.assertIn(permission, release_job)

    def test_checkout_keeps_no_credentials(self):
        checkouts = WORKFLOW.count("uses: actions/checkout@")
        self.assertGreater(checkouts, 0)
        self.assertEqual(WORKFLOW.count("persist-credentials: false"), checkouts)

    def test_actions_are_pinned_to_commits(self):
        for action in re.findall(r"uses: (\S+)", WORKFLOW):
            self.assertRegex(action, r"@[0-9a-f]{40}$", action)


if __name__ == "__main__":
    unittest.main()
