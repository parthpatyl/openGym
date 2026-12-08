package ch.duartesantos.opengym;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.AnimatorSet;
import android.animation.ObjectAnimator;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * Draws a translucent Sileo-styled glass rest timer pill & card over other apps
 * using WindowManager when openGym is backgrounded or exited.
 */
public class FloatingTimerOverlay {
    public interface Callbacks {
        void onMinus15();
        void onPlus15();
        void onSkip();
        void onMinimizedChanged(boolean minimized);
    }

    private final Context context;
    private final WindowManager windowManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Callbacks callbacks;

    private FrameLayout rootContainer;
    private WindowManager.LayoutParams params;
    private boolean isAttached = false;
    private boolean isMinimized = false;
    private boolean showingCompletion = false;

    // Views updated in place each second
    private LinearLayout expandedView;
    private LinearLayout minimizedView;
    private LinearLayout completionView;
    private LinearLayout midRow;
    private LinearLayout actsRow;
    private View dotExpanded;
    private View dotMinimized;
    private TextView miniClockView;
    private TextView clockView;
    private TextView statusView;
    private TextView exerciseView;
    private TextView setView;
    private ProgressBar progressBar;
    private FrameLayout skipBtn;
    private ImageView skipIconView;
    private TextView completeBadge;
    private TextView completeTitle;

    private int lastAccentColor = Color.parseColor("#30D158");
    private int animGeneration = 0;
    private boolean isModeAnimating = false;
    private AnimatorSet activeModeAnimator;
    private final Runnable autoHideCompletion = this::hideWithAnimation;

    public FloatingTimerOverlay(Context ctx, Callbacks cb) {
        this.context = ctx.getApplicationContext();
        this.windowManager = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
        this.callbacks = cb;
    }

    public static boolean canDraw(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        return Settings.canDrawOverlays(ctx);
    }

    public void setMinimized(boolean minimized) {
        mainHandler.post(() -> {
            if (this.isMinimized == minimized) return;
            this.isMinimized = minimized;
            if (isAttached && !showingCompletion) {
                animateModeTransition(minimized);
            }
        });
    }

    public boolean isMinimized() {
        return isMinimized;
    }

    public void showOrUpdate(String timeStr, String statusText, String exerciseName, String setInfo, int progress, int accentColor) {
        mainHandler.post(() -> {
            if (!canDraw(context) || windowManager == null) {
                hideImmediate();
                return;
            }
            mainHandler.removeCallbacks(autoHideCompletion);
            showingCompletion = false;
            ensureBuilt();

            if (lastAccentColor != accentColor) {
                lastAccentColor = accentColor;
                applyAccent(accentColor);
            }

            miniClockView.setText("Rest · " + timeStr);
            clockView.setText(timeStr);
            statusView.setText(statusText);
            statusView.setTextColor(accentColor);

            exerciseView.setText(exerciseName.isEmpty() ? "Workout" : exerciseName);
            if (setInfo != null && !setInfo.isEmpty()) {
                setView.setText(setInfo);
                setView.setVisibility(View.VISIBLE);
            } else {
                setView.setVisibility(View.GONE);
            }
            progressBar.setProgress(Math.min(100, Math.max(0, progress)));

            if (!isModeAnimating) {
                boolean wasShowingCompletion = completionView != null && completionView.getVisibility() == View.VISIBLE;
                boolean curShowingMini = minimizedView != null && minimizedView.getVisibility() == View.VISIBLE;
                boolean curShowingExp = expandedView != null && expandedView.getVisibility() == View.VISIBLE;
                if (isAttached && !wasShowingCompletion && curShowingMini != isMinimized && (curShowingMini || curShowingExp)) {
                    animateModeTransition(isMinimized);
                } else {
                    syncModeVisibility();
                }
            }
            attachIfNeeded();
        });
    }

    public void showCompletion(int accentColor, Runnable onFinish) {
        mainHandler.post(() -> {
            if (!canDraw(context) || windowManager == null) {
                if (onFinish != null) onFinish.run();
                return;
            }
            mainHandler.removeCallbacks(autoHideCompletion);
            cancelModeAnim();
            showingCompletion = true;
            ensureBuilt();

            if (lastAccentColor != accentColor) {
                lastAccentColor = accentColor;
                applyAccent(accentColor);
            }

            syncModeVisibility();
            boolean wasAttached = isAttached;
            attachIfNeeded();
            if (wasAttached && completionView != null) {
                completionView.setScaleX(0.84f);
                completionView.setScaleY(0.84f);
                completionView.setAlpha(0f);
                completionView.animate()
                        .scaleX(1f)
                        .scaleY(1f)
                        .alpha(1f)
                        .setDuration(260)
                        .setInterpolator(new OvershootInterpolator(1.15f))
                        .start();
            }
            mainHandler.postDelayed(() -> animateOutAndHide(onFinish), 2950);
        });
    }

    public void hide() {
        mainHandler.post(() -> {
            mainHandler.removeCallbacks(autoHideCompletion);
            showingCompletion = false;
            cancelModeAnim();
            hideImmediate();
        });
    }

    private void hideWithAnimation() {
        animateOutAndHide(null);
    }

    private void animateOutAndHide(Runnable onFinish) {
        if (!isAttached || rootContainer == null) {
            hideImmediate();
            if (onFinish != null) onFinish.run();
            return;
        }
        final int gen = ++animGeneration;
        rootContainer.animate().cancel();
        rootContainer.animate()
                .alpha(0f)
                .scaleX(0.88f)
                .scaleY(0.88f)
                .translationY(-dp(8))
                .setDuration(220)
                .setInterpolator(new DecelerateInterpolator(1.6f))
                .withEndAction(() -> {
                    if (gen != animGeneration) return;
                    hideImmediate();
                    if (onFinish != null) onFinish.run();
                })
                .start();
    }

    private void hideImmediate() {
        cancelModeAnim();
        if (isAttached && rootContainer != null && windowManager != null) {
            try {
                rootContainer.animate().cancel();
                resetRootTransforms();
                windowManager.removeViewImmediate(rootContainer);
            } catch (Exception ignored) {}
            isAttached = false;
        }
    }

    private void attachIfNeeded() {
        if (!isAttached && rootContainer != null && windowManager != null) {
            try {
                resetRootTransforms();
                rootContainer.setAlpha(0f);
                rootContainer.setScaleX(0.88f);
                rootContainer.setScaleY(0.88f);
                rootContainer.setTranslationY(-dp(10));
                windowManager.addView(rootContainer, params);
                isAttached = true;
                rootContainer.animate()
                        .alpha(1f)
                        .scaleX(1f)
                        .scaleY(1f)
                        .translationY(0f)
                        .setDuration(280)
                        .setInterpolator(new OvershootInterpolator(1.12f))
                        .start();
            } catch (Exception e) {
                android.util.Log.e("FloatingTimerOverlay", "Failed to add overlay window", e);
            }
        } else if (!isModeAnimating) {
            safeUpdateLayout();
        }
    }

    private void safeUpdateLayout() {
        if (isAttached && rootContainer != null && windowManager != null) {
            try {
                windowManager.updateViewLayout(rootContainer, params);
            } catch (Exception ignored) {}
        }
    }

    private int getExpandedWidth() {
        return Math.min(dp(344), context.getResources().getDisplayMetrics().widthPixels - dp(24));
    }

    private void cancelModeAnim() {
        animGeneration++;
        isModeAnimating = false;
        if (activeModeAnimator != null) {
            activeModeAnimator.cancel();
            activeModeAnimator = null;
        }
        if (expandedView != null) {
            expandedView.animate().cancel();
            expandedView.setLayerType(View.LAYER_TYPE_NONE, null);
            resetViewTransforms(expandedView);
        }
        if (minimizedView != null) {
            minimizedView.animate().cancel();
            minimizedView.setLayerType(View.LAYER_TYPE_NONE, null);
            resetViewTransforms(minimizedView);
        }
        if (midRow != null) resetViewTransforms(midRow);
        if (progressBar != null) resetViewTransforms(progressBar);
        if (actsRow != null) resetViewTransforms(actsRow);
    }

    private void resetRootTransforms() {
        if (rootContainer == null) return;
        rootContainer.setAlpha(1f);
        rootContainer.setScaleX(1f);
        rootContainer.setScaleY(1f);
        rootContainer.setTranslationY(0f);
    }

    private void resetViewTransforms(View v) {
        if (v == null) return;
        v.setAlpha(1f);
        v.setScaleX(1f);
        v.setScaleY(1f);
        v.setTranslationY(0f);
    }

    private void runAfterLayout(final int gen, final Runnable action) {
        if (rootContainer == null) return;
        final ViewTreeObserver vto = rootContainer.getViewTreeObserver();
        vto.addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override
            public boolean onPreDraw() {
                if (rootContainer != null && rootContainer.getViewTreeObserver().isAlive()) {
                    rootContainer.getViewTreeObserver().removeOnPreDrawListener(this);
                }
                if (gen == animGeneration && isAttached) {
                    action.run();
                }
                return true;
            }
        });
        rootContainer.requestLayout();
    }

    private void animateModeTransition(boolean toMinimized) {
        if (expandedView == null || minimizedView == null) return;
        cancelModeAnim();
        final int gen = ++animGeneration;
        isModeAnimating = true;

        final int expW = getExpandedWidth();
        // Keep the wide window frame active during morph so the card never clips while scaling
        if (params.width != expW) {
            params.width = expW;
            // Clamp horizontal drag offset before expanding so the full card stays within screen bounds
            int maxOffsetX = Math.max(0, (context.getResources().getDisplayMetrics().widthPixels - expW) / 2);
            if (Math.abs(params.x) > maxOffsetX) {
                params.x = params.x > 0 ? maxOffsetX : -maxOffsetX;
            }
            safeUpdateLayout();
        }

        if (completionView != null) completionView.setVisibility(View.GONE);

        if (toMinimized) {
            expandedView.setVisibility(View.VISIBLE);
            minimizedView.setVisibility(View.VISIBLE);
            minimizedView.setAlpha(0f);

            runAfterLayout(gen, () -> {
                expandedView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
                minimizedView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

                expandedView.setPivotX(expandedView.getWidth() > 0 ? expandedView.getWidth() / 2f : expW / 2f);
                expandedView.setPivotY(0f);

                minimizedView.setPivotX(minimizedView.getWidth() / 2f);
                minimizedView.setPivotY(0f);
                minimizedView.setScaleX(0.80f);
                minimizedView.setScaleY(0.80f);
                minimizedView.setTranslationY(dp(2));

                AnimatorSet expShrink = new AnimatorSet();
                expShrink.playTogether(
                        ObjectAnimator.ofFloat(expandedView, View.SCALE_X, 1f, 0.44f),
                        ObjectAnimator.ofFloat(expandedView, View.SCALE_Y, 1f, 0.28f),
                        ObjectAnimator.ofFloat(expandedView, View.ALPHA, 1f, 0f),
                        ObjectAnimator.ofFloat(expandedView, View.TRANSLATION_Y, 0f, -dp(4))
                );
                expShrink.setDuration(280);
                expShrink.setInterpolator(new DecelerateInterpolator(1.7f));

                AnimatorSet minPop = new AnimatorSet();
                minPop.playTogether(
                        ObjectAnimator.ofFloat(minimizedView, View.ALPHA, 0f, 1f),
                        ObjectAnimator.ofFloat(minimizedView, View.SCALE_X, 0.80f, 1f),
                        ObjectAnimator.ofFloat(minimizedView, View.SCALE_Y, 0.80f, 1f),
                        ObjectAnimator.ofFloat(minimizedView, View.TRANSLATION_Y, dp(2), 0f)
                );
                minPop.setStartDelay(75);
                minPop.setDuration(320);
                minPop.setInterpolator(new OvershootInterpolator(1.22f));

                AnimatorSet set = new AnimatorSet();
                set.playTogether(expShrink, minPop);
                activeModeAnimator = set;
                set.addListener(new AnimatorListenerAdapter() {
                    @Override
                    public void onAnimationEnd(Animator animation) {
                        if (gen != animGeneration) return;
                        activeModeAnimator = null;
                        isModeAnimating = false;
                        expandedView.setLayerType(View.LAYER_TYPE_NONE, null);
                        minimizedView.setLayerType(View.LAYER_TYPE_NONE, null);
                        resetViewTransforms(expandedView);
                        resetViewTransforms(minimizedView);
                        syncModeVisibility();
                        safeUpdateLayout();
                    }
                });
                set.start();
            });
        } else {
            // Resize WindowManager surface to expW first while only minimizedView is visible,
            // then wait one frame before revealing expandedView so SurfaceFlinger never flickers left.
            rootContainer.post(() -> {
                if (gen != animGeneration || !isAttached) return;
                expandedView.setVisibility(View.VISIBLE);
                minimizedView.setVisibility(View.VISIBLE);
                expandedView.setAlpha(0f);

                runAfterLayout(gen, () -> {
                expandedView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
                minimizedView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

                expandedView.setPivotX(expandedView.getWidth() > 0 ? expandedView.getWidth() / 2f : expW / 2f);
                expandedView.setPivotY(0f);
                expandedView.setScaleX(0.44f);
                expandedView.setScaleY(0.28f);
                expandedView.setTranslationY(-dp(6));

                minimizedView.setPivotX(minimizedView.getWidth() / 2f);
                minimizedView.setPivotY(0f);

                if (midRow != null) {
                    midRow.setAlpha(0f);
                    midRow.setTranslationY(-dp(6));
                }
                if (progressBar != null) progressBar.setAlpha(0f);
                if (actsRow != null) {
                    actsRow.setAlpha(0f);
                    actsRow.setTranslationY(-dp(8));
                }

                AnimatorSet minOut = new AnimatorSet();
                minOut.playTogether(
                        ObjectAnimator.ofFloat(minimizedView, View.ALPHA, 1f, 0f),
                        ObjectAnimator.ofFloat(minimizedView, View.SCALE_X, 1f, 0.86f),
                        ObjectAnimator.ofFloat(minimizedView, View.SCALE_Y, 1f, 0.86f)
                );
                minOut.setDuration(180);
                minOut.setInterpolator(new DecelerateInterpolator(1.5f));

                AnimatorSet expBloom = new AnimatorSet();
                expBloom.playTogether(
                        ObjectAnimator.ofFloat(expandedView, View.SCALE_X, 0.44f, 1f),
                        ObjectAnimator.ofFloat(expandedView, View.SCALE_Y, 0.28f, 1f),
                        ObjectAnimator.ofFloat(expandedView, View.ALPHA, 0.1f, 1f),
                        ObjectAnimator.ofFloat(expandedView, View.TRANSLATION_Y, -dp(6), 0f)
                );
                expBloom.setDuration(380);
                expBloom.setInterpolator(new OvershootInterpolator(1.2f));

                AnimatorSet bodyIn = new AnimatorSet();
                bodyIn.playTogether(
                        ObjectAnimator.ofFloat(midRow, View.ALPHA, 0f, 1f),
                        ObjectAnimator.ofFloat(midRow, View.TRANSLATION_Y, -dp(6), 0f),
                        ObjectAnimator.ofFloat(progressBar, View.ALPHA, 0f, 1f),
                        ObjectAnimator.ofFloat(actsRow, View.ALPHA, 0f, 1f),
                        ObjectAnimator.ofFloat(actsRow, View.TRANSLATION_Y, -dp(8), 0f)
                );
                bodyIn.setStartDelay(65);
                bodyIn.setDuration(280);
                bodyIn.setInterpolator(new DecelerateInterpolator(1.4f));

                AnimatorSet set = new AnimatorSet();
                set.playTogether(minOut, expBloom, bodyIn);
                activeModeAnimator = set;
                set.addListener(new AnimatorListenerAdapter() {
                    @Override
                    public void onAnimationEnd(Animator animation) {
                        if (gen != animGeneration) return;
                        activeModeAnimator = null;
                        isModeAnimating = false;
                        expandedView.setLayerType(View.LAYER_TYPE_NONE, null);
                        minimizedView.setLayerType(View.LAYER_TYPE_NONE, null);
                        resetViewTransforms(expandedView);
                        resetViewTransforms(minimizedView);
                        resetViewTransforms(midRow);
                        resetViewTransforms(progressBar);
                        resetViewTransforms(actsRow);
                        syncModeVisibility();
                    }
                });
                set.start();
            });
            });
        }
    }

    private void syncModeVisibility() {
        if (expandedView == null) return;
        if (showingCompletion) {
            expandedView.setVisibility(View.GONE);
            minimizedView.setVisibility(View.GONE);
            completionView.setVisibility(View.VISIBLE);
            params.width = WindowManager.LayoutParams.WRAP_CONTENT;
        } else if (isMinimized) {
            expandedView.setVisibility(View.GONE);
            minimizedView.setVisibility(View.VISIBLE);
            completionView.setVisibility(View.GONE);
            params.width = WindowManager.LayoutParams.WRAP_CONTENT;
        } else {
            expandedView.setVisibility(View.VISIBLE);
            minimizedView.setVisibility(View.GONE);
            completionView.setVisibility(View.GONE);
            params.width = getExpandedWidth();
        }
    }

    private void ensureBuilt() {
        if (rootContainer != null) return;

        params = new WindowManager.LayoutParams(
                getExpandedWidth(),
                WindowManager.LayoutParams.WRAP_CONTENT,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                        : WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT
        );
        params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        params.x = 0;
        // Sit snug right under the Android status bar / camera notch
        params.y = getStatusBarHeight() + dp(4);

        rootContainer = new FrameLayout(context);
        rootContainer.setClipChildren(false);
        rootContainer.setClipToPadding(false);
        rootContainer.setPadding(dp(4), dp(4), dp(4), dp(4));

        // 1) Expanded Translucent Glass Card
        expandedView = new LinearLayout(context);
        expandedView.setOrientation(LinearLayout.VERTICAL);
        expandedView.setPadding(dp(16), dp(12), dp(16), dp(14));
        expandedView.setBackground(makeGlassDrawable(22));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            expandedView.setElevation(dp(12));
        }
        attachDragTouch(expandedView, false);

        // Header bar: [Dot] Rest Timer | [Open icon] [Minimize icon]
        LinearLayout topBar = new LinearLayout(context);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);

        dotExpanded = new View(context);
        LinearLayout.LayoutParams dotLp = new LinearLayout.LayoutParams(dp(10), dp(10));
        dotLp.setMarginEnd(dp(8));
        dotExpanded.setLayoutParams(dotLp);
        topBar.addView(dotExpanded);

        TextView headerTitle = new TextView(context);
        headerTitle.setText("Rest Timer");
        headerTitle.setTextColor(Color.WHITE);
        headerTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        headerTitle.setTypeface(Typeface.DEFAULT_BOLD);
        headerTitle.setLayoutParams(new LinearLayout.LayoutParams(0, WindowManager.LayoutParams.WRAP_CONTENT, 1f));
        topBar.addView(headerTitle);

        FrameLayout openBtn = makeIconCircleChip(createVectorBitmap("open", Color.WHITE, 14), 28);
        LinearLayout.LayoutParams openLp = new LinearLayout.LayoutParams(dp(28), dp(28));
        openLp.setMarginEnd(dp(6));
        openBtn.setLayoutParams(openLp);
        openBtn.setContentDescription("Open App");
        openBtn.setOnClickListener(v -> launchApp());
        topBar.addView(openBtn);

        FrameLayout minimizeBtn = makeIconCircleChip(createVectorBitmap("minimize", Color.WHITE, 14), 28);
        minimizeBtn.setLayoutParams(new LinearLayout.LayoutParams(dp(28), dp(28)));
        minimizeBtn.setContentDescription("Minimize");
        minimizeBtn.setOnClickListener(v -> {
            isMinimized = true;
            animateModeTransition(true);
            if (callbacks != null) callbacks.onMinimizedChanged(true);
        });
        topBar.addView(minimizeBtn);
        expandedView.addView(topBar);

        // Middle clock + exercise row
        midRow = new LinearLayout(context);
        midRow.setOrientation(LinearLayout.HORIZONTAL);
        midRow.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams midLp = new LinearLayout.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
        midLp.topMargin = dp(10);
        midLp.bottomMargin = dp(10);
        midRow.setLayoutParams(midLp);

        LinearLayout leftCol = new LinearLayout(context);
        leftCol.setOrientation(LinearLayout.VERTICAL);
        clockView = new TextView(context);
        clockView.setText("1:30");
        clockView.setTextColor(Color.WHITE);
        clockView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        clockView.setTypeface(Typeface.DEFAULT_BOLD);
        clockView.setIncludeFontPadding(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            clockView.setFontFeatureSettings("tnum");
        }
        leftCol.addView(clockView);

        statusView = new TextView(context);
        statusView.setText("Resting");
        statusView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        statusView.setTypeface(Typeface.DEFAULT_BOLD);
        leftCol.addView(statusView);
        midRow.addView(leftCol);

        LinearLayout rightCol = new LinearLayout(context);
        rightCol.setOrientation(LinearLayout.VERTICAL);
        rightCol.setGravity(Gravity.END);
        LinearLayout.LayoutParams rightLp = new LinearLayout.LayoutParams(0, WindowManager.LayoutParams.WRAP_CONTENT, 1f);
        rightLp.setMarginStart(dp(12));
        rightCol.setLayoutParams(rightLp);

        exerciseView = new TextView(context);
        exerciseView.setTextColor(Color.WHITE);
        exerciseView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        exerciseView.setTypeface(Typeface.DEFAULT_BOLD);
        exerciseView.setSingleLine(true);
        exerciseView.setEllipsize(TextUtils.TruncateAt.END);
        exerciseView.setGravity(Gravity.END);
        rightCol.addView(exerciseView);

        setView = new TextView(context);
        setView.setTextColor(Color.parseColor("#CBD5E1"));
        setView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        setView.setGravity(Gravity.END);
        rightCol.addView(setView);
        midRow.addView(rightCol);
        expandedView.addView(midRow);

        // Progress Bar
        progressBar = new ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setProgress(100);
        LinearLayout.LayoutParams pbLp = new LinearLayout.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, dp(4));
        pbLp.bottomMargin = dp(12);
        progressBar.setLayoutParams(pbLp);
        expandedView.addView(progressBar);

        // Icon CTA row: [↺ 15] [↻ 15] [▶|]
        actsRow = new LinearLayout(context);
        actsRow.setOrientation(LinearLayout.HORIZONTAL);

        LinearLayout minusBtn = makeAdjustPill("rewind", "15");
        LinearLayout.LayoutParams aLp1 = new LinearLayout.LayoutParams(0, dp(36), 1f);
        aLp1.setMarginEnd(dp(8));
        minusBtn.setLayoutParams(aLp1);
        minusBtn.setOnClickListener(v -> { if (callbacks != null) callbacks.onMinus15(); });
        actsRow.addView(minusBtn);

        LinearLayout plusBtn = makeAdjustPill("forward", "15");
        LinearLayout.LayoutParams aLp2 = new LinearLayout.LayoutParams(0, dp(36), 1f);
        aLp2.setMarginEnd(dp(8));
        plusBtn.setLayoutParams(aLp2);
        plusBtn.setOnClickListener(v -> { if (callbacks != null) callbacks.onPlus15(); });
        actsRow.addView(plusBtn);

        skipBtn = new FrameLayout(context);
        LinearLayout.LayoutParams aLp3 = new LinearLayout.LayoutParams(0, dp(36), 1f);
        skipBtn.setLayoutParams(aLp3);
        skipBtn.setContentDescription("Skip");
        skipIconView = new ImageView(context);
        FrameLayout.LayoutParams skLp = new FrameLayout.LayoutParams(dp(18), dp(18), Gravity.CENTER);
        skipIconView.setLayoutParams(skLp);
        skipBtn.addView(skipIconView);
        skipBtn.setOnClickListener(v -> { if (callbacks != null) callbacks.onSkip(); });
        actsRow.addView(skipBtn);
        expandedView.addView(actsRow);

        // 2) Minimized Draggable Glass Pill
        minimizedView = new LinearLayout(context);
        minimizedView.setOrientation(LinearLayout.HORIZONTAL);
        minimizedView.setGravity(Gravity.CENTER_VERTICAL);
        minimizedView.setPadding(dp(12), dp(7), dp(8), dp(7));
        minimizedView.setBackground(makeGlassDrawable(999));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            minimizedView.setElevation(dp(10));
        }
        attachDragTouch(minimizedView, true);

        dotMinimized = new View(context);
        LinearLayout.LayoutParams dMiniLp = new LinearLayout.LayoutParams(dp(9), dp(9));
        dMiniLp.setMarginEnd(dp(8));
        dotMinimized.setLayoutParams(dMiniLp);
        minimizedView.addView(dotMinimized);

        miniClockView = new TextView(context);
        miniClockView.setText("Rest · 1:30");
        miniClockView.setTextColor(Color.WHITE);
        miniClockView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        miniClockView.setTypeface(Typeface.DEFAULT_BOLD);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            miniClockView.setFontFeatureSettings("tnum");
        }
        minimizedView.addView(miniClockView);

        FrameLayout expandChip = makeIconCircleChip(createVectorBitmap("expand", Color.WHITE, 13), 24);
        LinearLayout.LayoutParams exLp = new LinearLayout.LayoutParams(dp(24), dp(24));
        exLp.setMarginStart(dp(8));
        expandChip.setLayoutParams(exLp);
        minimizedView.addView(expandChip);

        // 3) Completion Banner Pill ("Rest Over — Next Set!")
        completionView = new LinearLayout(context);
        completionView.setOrientation(LinearLayout.HORIZONTAL);
        completionView.setGravity(Gravity.CENTER_VERTICAL);
        completionView.setPadding(dp(12), dp(8), dp(14), dp(8));
        completionView.setBackground(makeGlassDrawable(999));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            completionView.setElevation(dp(12));
        }
        completionView.setOnClickListener(v -> {
            hideImmediate();
            launchApp();
        });

        completeBadge = new TextView(context);
        completeBadge.setText("✓");
        completeBadge.setGravity(Gravity.CENTER);
        completeBadge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        completeBadge.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams cbLp = new LinearLayout.LayoutParams(dp(22), dp(22));
        cbLp.setMarginEnd(dp(8));
        completeBadge.setLayoutParams(cbLp);
        completionView.addView(completeBadge);

        completeTitle = new TextView(context);
        completeTitle.setText("Rest Over — Next Set");
        completeTitle.setTextColor(Color.WHITE);
        completeTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        completeTitle.setTypeface(Typeface.DEFAULT_BOLD);
        completionView.addView(completeTitle);

        rootContainer.addView(expandedView, new FrameLayout.LayoutParams(getExpandedWidth(), WindowManager.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.CENTER_HORIZONTAL));
        rootContainer.addView(minimizedView, new FrameLayout.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.CENTER_HORIZONTAL));
        rootContainer.addView(completionView, new FrameLayout.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.CENTER_HORIZONTAL));

        applyAccent(lastAccentColor);
    }

    private void attachDragTouch(View target, boolean expandOnTap) {
        final float[] downRaw = new float[2];
        final int[] startParams = new int[2];
        final boolean[] dragging = new boolean[1];

        target.setOnTouchListener((v, event) -> {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downRaw[0] = event.getRawX();
                    downRaw[1] = event.getRawY();
                    startParams[0] = params.x;
                    startParams[1] = params.y;
                    dragging[0] = false;
                    if (expandOnTap) {
                        v.animate().scaleX(0.95f).scaleY(0.95f).setDuration(90).start();
                    }
                    return expandOnTap;
                case MotionEvent.ACTION_MOVE:
                    float dx = event.getRawX() - downRaw[0];
                    float dy = event.getRawY() - downRaw[1];
                    if (Math.hypot(dx, dy) > dp(8)) {
                        if (!dragging[0] && expandOnTap) {
                            v.animate().scaleX(1f).scaleY(1f).setDuration(110).start();
                        }
                        dragging[0] = true;
                        params.x = startParams[0] + Math.round(dx);
                        params.y = Math.max(dp(12), startParams[1] + Math.round(dy));
                        safeUpdateLayout();
                        return true;
                    }
                    return false;
                case MotionEvent.ACTION_UP:
                    if (expandOnTap) {
                        v.animate().scaleX(1f).scaleY(1f).setDuration(120).start();
                    }
                    if (!dragging[0] && expandOnTap) {
                        isMinimized = false;
                        animateModeTransition(false);
                        if (callbacks != null) callbacks.onMinimizedChanged(false);
                        return true;
                    }
                    return dragging[0];
                case MotionEvent.ACTION_CANCEL:
                    if (expandOnTap) {
                        v.animate().scaleX(1f).scaleY(1f).setDuration(120).start();
                    }
                    return false;
            }
            return false;
        });
    }

    private void launchApp() {
        try {
            Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                context.startActivity(launchIntent);
            }
        } catch (Exception ignored) {}
    }

    private void applyAccent(int accent) {
        if (dotExpanded != null) dotExpanded.setBackground(makeCircleDrawable(accent));
        if (dotMinimized != null) dotMinimized.setBackground(makeCircleDrawable(accent));
        int onAcc = isColorLight(accent) ? Color.BLACK : Color.WHITE;
        if (completeBadge != null) {
            completeBadge.setBackground(makeCircleDrawable(accent));
            completeBadge.setTextColor(onAcc);
        }
        if (skipBtn != null) {
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(accent);
            bg.setCornerRadius(dp(999));
            skipBtn.setBackground(bg);
            if (skipIconView != null) {
                skipIconView.setImageBitmap(createVectorBitmap("skip", onAcc, 17));
            }
        }
        if (progressBar != null) {
            GradientDrawable track = new GradientDrawable();
            track.setColor(Color.parseColor("#33FFFFFF"));
            track.setCornerRadius(dp(999));

            GradientDrawable fill = new GradientDrawable();
            fill.setColor(accent);
            fill.setCornerRadius(dp(999));
            ClipDrawable clip = new ClipDrawable(fill, Gravity.START, ClipDrawable.HORIZONTAL);

            LayerDrawable layers = new LayerDrawable(new Drawable[]{track, clip});
            layers.setId(0, android.R.id.background);
            layers.setId(1, android.R.id.progress);
            progressBar.setProgressDrawable(layers);
        }
    }

    private FrameLayout makeIconCircleChip(Bitmap bmp, int sizeDp) {
        FrameLayout chip = new FrameLayout(context);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(Color.parseColor("#24FFFFFF"));
        bg.setStroke(dp(1), Color.parseColor("#3DFFFFFF"));
        chip.setBackground(bg);
        ImageView iv = new ImageView(context);
        iv.setImageBitmap(bmp);
        chip.addView(iv, new FrameLayout.LayoutParams(dp(sizeDp - 10), dp(sizeDp - 10), Gravity.CENTER));
        return chip;
    }

    private LinearLayout makeAdjustPill(String iconKind, String num) {
        LinearLayout pill = new LinearLayout(context);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#22FFFFFF"));
        bg.setCornerRadius(dp(999));
        bg.setStroke(dp(1), Color.parseColor("#38FFFFFF"));
        pill.setBackground(bg);

        ImageView iv = new ImageView(context);
        iv.setImageBitmap(createVectorBitmap(iconKind, Color.WHITE, 14));
        LinearLayout.LayoutParams iLp = new LinearLayout.LayoutParams(dp(14), dp(14));
        iLp.setMarginEnd(dp(4));
        iv.setLayoutParams(iLp);
        pill.addView(iv);

        TextView tv = new TextView(context);
        tv.setText(num);
        tv.setTextColor(Color.WHITE);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        tv.setTypeface(Typeface.DEFAULT_BOLD);
        pill.addView(tv);
        return pill;
    }

    private Bitmap createVectorBitmap(String kind, int color, int sizeDp) {
        int px = Math.max(12, dp(sizeDp));
        Bitmap bmp = Bitmap.createBitmap(px, px, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setColor(color);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(px * 0.11f);
        stroke.setStrokeCap(Paint.Cap.ROUND);
        stroke.setStrokeJoin(Paint.Join.ROUND);

        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setColor(color);
        fill.setStyle(Paint.Style.FILL);

        float s = px;
        if ("minimize".equals(kind)) {
            Path p = new Path();
            p.moveTo(s * 0.24f, s * 0.62f);
            p.lineTo(s * 0.50f, s * 0.36f);
            p.lineTo(s * 0.76f, s * 0.62f);
            c.drawPath(p, stroke);
        } else if ("expand".equals(kind)) {
            Path p = new Path();
            p.moveTo(s * 0.24f, s * 0.38f);
            p.lineTo(s * 0.50f, s * 0.64f);
            p.lineTo(s * 0.76f, s * 0.38f);
            c.drawPath(p, stroke);
        } else if ("open".equals(kind)) {
            Path p = new Path();
            p.moveTo(s * 0.30f, s * 0.70f);
            p.lineTo(s * 0.72f, s * 0.28f);
            p.moveTo(s * 0.42f, s * 0.28f);
            p.lineTo(s * 0.72f, s * 0.28f);
            p.lineTo(s * 0.72f, s * 0.58f);
            c.drawPath(p, stroke);
        } else if ("skip".equals(kind)) {
            Path tri = new Path();
            tri.moveTo(s * 0.22f, s * 0.22f);
            tri.lineTo(s * 0.64f, s * 0.50f);
            tri.lineTo(s * 0.22f, s * 0.78f);
            tri.close();
            c.drawPath(tri, fill);
            c.drawLine(s * 0.76f, s * 0.24f, s * 0.76f, s * 0.76f, stroke);
        } else if ("rewind".equals(kind)) {
            RectF oval = new RectF(s * 0.20f, s * 0.20f, s * 0.80f, s * 0.80f);
            c.drawArc(oval, 195f, 290f, false, stroke);
            Path arrow = new Path();
            arrow.moveTo(s * 0.18f, s * 0.22f);
            arrow.lineTo(s * 0.18f, s * 0.44f);
            arrow.lineTo(s * 0.38f, s * 0.44f);
            c.drawPath(arrow, stroke);
        } else if ("forward".equals(kind)) {
            RectF oval = new RectF(s * 0.20f, s * 0.20f, s * 0.80f, s * 0.80f);
            c.drawArc(oval, -15f, -290f, false, stroke);
            Path arrow = new Path();
            arrow.moveTo(s * 0.82f, s * 0.22f);
            arrow.lineTo(s * 0.82f, s * 0.44f);
            arrow.lineTo(s * 0.62f, s * 0.44f);
            c.drawPath(arrow, stroke);
        }
        return bmp;
    }

    private GradientDrawable makeGlassDrawable(int radiusDp) {
        GradientDrawable d = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{Color.parseColor("#CC1A2236"), Color.parseColor("#B50E1320")}
        );
        d.setCornerRadius(dp(radiusDp));
        d.setStroke(dp(1), Color.parseColor("#44FFFFFF"));
        return d;
    }

    private GradientDrawable makeCircleDrawable(int color) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setColor(color);
        return d;
    }

    private boolean isColorLight(int color) {
        double lum = (0.299 * Color.red(color) + 0.587 * Color.green(color) + 0.114 * Color.blue(color)) / 255.0;
        return lum > 0.5;
    }

    private int getStatusBarHeight() {
        int resId = context.getResources().getIdentifier("status_bar_height", "dimen", "android");
        return resId > 0 ? context.getResources().getDimensionPixelSize(resId) : dp(28);
    }

    private int dp(int value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }
}
