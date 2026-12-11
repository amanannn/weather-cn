/* tempBar.js
 *
 * macOS Weather-style Cairo gradient temperature range bar for GNOME Shell.
 */

import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {tempToRgb} from './weatherIcons.js';

/**
 * Append a rounded capsule subpath to a Cairo context.
 * @param {Cairo.Context} cr
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 */
function drawCapsulePath(cr, x, y, w, h) {
    const r = Math.min(h / 2, w / 2);
    cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    cr.arc(x + r, y + r, r, Math.PI / 2, (3 * Math.PI) / 2);
    cr.closePath();
}

export const TempRangeBar = GObject.registerClass(
class TempRangeBar extends St.DrawingArea {
    _init({dayMin, dayMax, weekMin, weekMax, currentTemp = null}) {
        super._init({
            style_class: 'weather-temp-bar',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._dayMin = dayMin;
        this._dayMax = dayMax;
        this._weekMin = weekMin;
        this._weekMax = weekMax;
        this._currentTemp = currentTemp;

        this.connect('repaint', () => this._onRepaint());
    }

    _onRepaint() {
        const cr = this.get_context();
        try {
            const [w, h] = this.get_surface_size();
            if (w <= 4 || h <= 2)
                return;

            const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
            const barH = Math.max(4, Math.round(5 * scaleFactor));
            const barY = (h - barH) / 2;

            // Background track
            drawCapsulePath(cr, 0, barY, w, barH);
            cr.setSourceRGBA(1, 1, 1, 0.13);
            cr.fill();

            const span = Math.max(1, this._weekMax - this._weekMin);
            const startFrac = Math.max(0, Math.min(1, (this._dayMin - this._weekMin) / span));
            const endFrac = Math.max(startFrac, Math.min(1, (this._dayMax - this._weekMin) / span));

            let barX = startFrac * w;
            let barW = Math.max(barH * 1.4, (endFrac - startFrac) * w);
            if (barX + barW > w)
                barX = Math.max(0, w - barW);

            const cMin = tempToRgb(this._dayMin);
            const cMid = tempToRgb((this._dayMin + this._dayMax) / 2);
            const cMax = tempToRgb(this._dayMax);

            const grad = new Cairo.LinearGradient(barX, 0, barX + barW, 0);
            grad.addColorStopRGBA(0, cMin[0], cMin[1], cMin[2], 0.96);
            grad.addColorStopRGBA(0.5, cMid[0], cMid[1], cMid[2], 0.96);
            grad.addColorStopRGBA(1, cMax[0], cMax[1], cMax[2], 0.96);

            drawCapsulePath(cr, barX, barY, barW, barH);
            cr.setSource(grad);
            cr.fill();

            // Current temperature dot (for today row)
            if (this._currentTemp !== null && Number.isFinite(this._currentTemp)) {
                const curFrac = Math.max(0, Math.min(1, (this._currentTemp - this._weekMin) / span));
                const dotRadius = barH * 0.56;
                const minDotX = barX + dotRadius;
                const maxDotX = barX + barW - dotRadius;
                const dotX = Math.max(minDotX, Math.min(maxDotX, curFrac * w));
                const dotY = h / 2;

                cr.arc(dotX, dotY, dotRadius + 1.4 * scaleFactor, 0, 2 * Math.PI);
                cr.setSourceRGBA(0.09, 0.10, 0.13, 0.92);
                cr.fill();

                cr.arc(dotX, dotY, dotRadius, 0, 2 * Math.PI);
                cr.setSourceRGBA(1, 1, 1, 0.98);
                cr.fill();
            }
        } finally {
            cr.$dispose();
        }
    }
});
