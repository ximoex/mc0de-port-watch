# mc0de-port-watch 1.0.0

Check local TCP listeners on the loopback interface only.

Requires Node.js 18 or later. MIT. Run npm test in the extracted source directory.

    mc0de-port-watch [--family ipv4|ipv6] [--ports LIST] [--timeout MS] [--json] [--quiet] [--output PATH]
    mc0de-port-watch --help
    mc0de-port-watch --version

Example from the extracted folder

    node mc0de-port-watch.cjs --family ipv4 --ports 3000,8080-8082 --timeout 500 --json

Use spaces between arguments. Quote paths with spaces. Prefix relative paths beginning with a dash with ./.
--quiet keeps final results. --json emits one object. --output requires a fresh path with an existing parent and creates JSON exclusively. Never use an existing file. A failed write can leave a partial file.

Exit 0 means complete without findings. Exit 2 indicates findings or incomplete coverage. Exit 1 indicates invalid arguments, fatal input or output failure. Check complete before interpreting an empty result. Numeric IDs preserve privacy at the cost of direct identification and can change between runs. Reports disclose counts and classifications. Keep reports and shell history private.


## Local checks

Default IPv4 is 127.0.0.1. IPv6 uses ::1 only. Default ports are 80,443,3000,8080. Use comma-separated numbers or ascending inclusive ranges from 1 to 65535. Up to 256 unique ports are checked in numeric order, one at a time. Each connection is destroyed immediately without sending application data. No external targets, UDP, banner reading, process inventory or service identification. Local services may log connections.

PW-001 identifies an open port by record ID. It is informational and does not cause exit 2. Open ports are not inherently defects. A refused connection is closed. Timeouts, permission problems and other failures are unknown and make the run incomplete. The per-port timeout defaults to 500 ms and accepts 50 through 2000 ms.

The overall 60-second limit can end a run early. Up to 256 ports at up to 2000 ms each can exceed it. The result is then marked incomplete (exit 2) with every unchecked port listed as unchecked, never as closed. The in-progress port may be unknown. No platform-specific inventory is included.

## Links

- Website: [mc0de.com](https://mc0de.com/)
- Source code: [github.com/ximoex/mc0de-port-watch](https://github.com/ximoex/mc0de-port-watch)
- npm: [npmjs.com/package/mc0de-port-watch](https://www.npmjs.com/package/mc0de-port-watch)

© 2026 mC0de. Released under the MIT License.
